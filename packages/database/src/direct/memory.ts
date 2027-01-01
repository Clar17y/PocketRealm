import {
  type AcceptedValues, acceptedValues, askDatabase, columnsIn, type FindPartners, inOrder, testFor, type Values,
} from './conditions';
import { duplicateKey, notFound } from './errors';
import { type Column, type Model, reachedByDeletion, type Relation } from './model';
import { part, range } from './read';
import { type Load, type Parent, type Parents, putPartners, type Row, RowShape } from './rows';
import { type Args, asList, groupedBy, isArgs, Statement } from './statement';
import { asStored, type SqlText } from './values';
import { type Change, changesOf, fixedDefault, newRow } from './write';

/** A row in memory. */
export interface KeptRow {
  /** What the database has. Of a new row it has nothing. */
  saved?: Values;
  /** What the work sees. Of a deleted row it sees nothing. */
  values?: Values;
  /** The columns that a change has set, and those that have decided about it. */
  reasons?: Set<Column>;
}

/** What the memory has of a table. */
export class Table {
  readonly rows: KeptRow[];
  private readonly indexes = new Map<Column, Map<SqlText, KeptRow[]>>();

  constructor(
    readonly model: Model,
    rows: readonly Values[] = [],
    /** The memory has every row with these values. Without any values that is the whole table. */
    readonly complete: ReadonlyMap<Column, string> | undefined = undefined,
    /** The memory also has every row that refers to one of its other rows this way. */
    readonly closed: Relation | undefined = undefined,
    /** Rows that others change all the time only take additions. Copies of whole tables take no changes at all. */
    readonly use: 'own' | 'shared' | 'copy' = 'own',
  ) {
    this.rows = rows.map((values) => ({ saved: values, values }));
  }

  /** The rows with these values, and maybe others. */
  candidates(accepted: AcceptedValues): readonly KeptRow[] {
    const [first] = accepted;
    if (this.use !== 'copy' || !first) return this.rows;
    const [column, texts] = first;
    const index = this.indexes.get(column) ?? groupedBy(this.rows, (row) => row.values![column.index]);
    this.indexes.set(column, index);
    return [...new Set(texts)].flatMap((text) => index.get(text) ?? []);
  }
}

/** Takes the place of a statement if the answer is made of whole rows. */
class WholeRow extends Statement {
  override column(_alias: string, { index }: Column): number {
    return index;
  }

  override calculation(): number {
    return askDatabase();
  }
}

const shapeOf = (model: Model, args: Args | undefined) => new RowShape(new WholeRow(), model, args, '', false);

/**
 * Rows of several tables that answer the same calls as the database. Every method either does the whole call or gives up
 * with `askDatabase`. Then `undo` has to take back what it has changed until there.
 */
export class Memory {
  private readonly tables = new Map<Model, Table>();
  /** The changes that the database doesn't know yet. */
  private readonly history: [table: Table, row: KeptRow, before: Pick<KeptRow, 'values' | 'reasons'>][] = [];

  add(table: Table): void {
    this.tables.set(table.model, table);
  }

  /** Somebody else than the memory has changed these tables. */
  forget(models: Iterable<Model>): void {
    for (const model of models) this.tables.delete(model);
  }

  /** The tables with changes that the database doesn't know yet. */
  get changed(): ReadonlySet<Table> {
    return new Set(this.history.map(([table]) => table));
  }

  /** The tables that look different to a question as soon as the database knows these changes. */
  get touched(): ReadonlySet<Model> {
    const deleted = this.history.flatMap(([{ model }, { values }]) => (values ? [] : model));
    return new Set([...this.history.map(([{ model }]) => model), ...reachedByDeletion(deleted)]);
  }

  get age(): number {
    return this.history.length;
  }

  /** Takes back all changes since then. */
  undo(age: number): void {
    for (const [, row, before] of this.history.splice(age).reverse()) Object.assign(row, before);
  }

  /** The database knows all changes now. */
  settle(): void {
    for (const [, row] of this.history) {
      row.saved = row.values;
      row.reasons = undefined;
    }
    this.history.length = 0;
  }

  // -------------------------------------------------------------------------
  // Questions
  // -------------------------------------------------------------------------

  findMany(model: Model, args: Args): Row[] {
    if (args.cursor !== undefined || args.distinct !== undefined) askDatabase();
    return this.build(model, args, this.choose(model, this.valuesOf(model, args.where), args));
  }

  findOne(model: Model, args: Args): Row | null {
    return this.findMany(model, { ...args, take: 1 })[0] ?? null;
  }

  count(model: Model, { where }: Args): number {
    return this.select(model, where).length;
  }

  groupBy(model: Model, { by, where, orderBy, ...calculations }: Args): Row[] {
    if (orderBy !== undefined) askDatabase();
    const columns = asList<string>(by).map((name) => columnOf(model, name));
    const groups = groupedBy(this.valuesOf(model, where), (values) =>
      (columns.length === 1 ? values[columns[0].index] : JSON.stringify(columns.map(({ index }) => values[index]))));
    return [...groups.values()].map((rows) => {
      const result: Row = {};
      for (const [name, wanted] of Object.entries(calculations)) {
        if (wanted) result[name] = calculateGroup(model, name, wanted, rows);
      }
      for (const { name, index, decode } of columns) {
        const text = rows[0][index];
        result[name] = text === null ? null : decode(text);
      }
      return result;
    });
  }

  private select(model: Model, where: unknown): KeptRow[] {
    const table = this.tables.get(model) ?? askDatabase();
    const accepted = acceptedValues(model, where);
    if (!this.hasAll(table, accepted)) askDatabase();
    const test = testFor(model, where, this.findPartners);
    return table.candidates(accepted).filter(({ values }) => values && (!test || test(values)));
  }

  private valuesOf(model: Model, where: unknown): Values[] {
    return this.select(model, where).map(({ values }) => values!);
  }

  /** Whether the memory has every row that has one of the accepted values in each of these columns. */
  private hasAll({ model, complete, closed, rows }: Table, accepted: AcceptedValues): boolean {
    if (complete && [...complete].every(([column, text]) => accepted.get(column)?.every((one) => one === text))) return true;
    if (closed && accepted.get(closed.here[0])?.every((text) => this.tables.get(closed.target)?.rows.some(isAt(closed.there, [text])))) return true;
    return [...model.uniques.values()].some((key) => {
      const [first, ...others] = key.map((column) => accepted.get(column));
      return first && others.every((texts) => texts?.length === 1)
        && first.every((text) => rows.some(isAt(key, [text, ...others.map((texts) => texts![0])])));
    });
  }

  private readonly findPartners: FindPartners = ({ target, here, there, isOwner }, values) => {
    const table = this.tables.get(target) ?? askDatabase();
    const texts = here.map(({ index }) => values[index]);
    if (texts.includes(null)) return [];
    const accepted = new Map(there.map((column, i) => [column, [texts[i]!]]));
    const isClosed = !isOwner && table.closed?.here[0] === there[0];
    if (!isClosed && !this.hasAll(table, accepted)) askDatabase();
    return table.candidates(accepted).map(({ values: partner }) => partner)
      .filter((partner): partner is Values => has(partner, there, texts));
  };

  /** The wanted part of these rows in the wanted order. */
  private choose(model: Model, rows: readonly Values[], args: Args): readonly Values[] {
    return part(inOrder(model, rows, args.orderBy), range(args));
  }

  private build(model: Model, args: Args, rows: readonly Values[]): Row[] {
    const parents: Parents = new Map();
    const shape = shapeOf(model, args);
    const built = rows.map((values) => shape.read(values, parents)!);
    this.attachAll(parents);
    return built;
  }

  private attachAll(parents: Parents): void {
    for (const [{ loads }, found] of parents) for (const load of loads) this.attach(load, found);
  }

  private attach({ relation, args = {} }: Load, parents: readonly Parent[]): void {
    const { target } = relation;
    if (args.cursor !== undefined || args.distinct !== undefined) askDatabase();
    const test = testFor(target, args.where, this.findPartners);
    this.attachAll(putPartners(relation, shapeOf(target, args), parents, ({ values }) => {
      const partners = this.findPartners(relation, values);
      return this.choose(target, test ? partners.filter(test) : partners, args);
    }));
  }

  // -------------------------------------------------------------------------
  // Changes
  // -------------------------------------------------------------------------

  create(model: Model, args: Args): Row {
    return this.createManyAndReturn(model, args)[0];
  }

  createMany(model: Model, args: Args): { count: number } {
    return { count: this.insert(model, { ...args, select: {} }).length };
  }

  createManyAndReturn(model: Model, args: Args): Row[] {
    return this.build(model, args, this.insert(model, args));
  }

  update(model: Model, args: Args): Row {
    const [row] = this.change(model, args.where, changesOf(model, args.data as Args));
    if (!row) throw notFound(model.name, 'an update');
    return this.build(model, args, [row.values!])[0];
  }

  updateMany(model: Model, { where, data }: Args): { count: number } {
    const changes = changesOf(model, data as Args);
    return { count: changes.length > 0 ? this.change(model, where, changes).length : 0 };
  }

  upsert(model: Model, args: Args): Row {
    const isThere = this.select(model, args.where).length > 0;
    return isThere ? this.update(model, { ...args, data: args.update }) : this.create(model, { ...args, data: args.create });
  }

  remove(model: Model, args: Args): Row {
    const removed = this.findOne(model, args);
    if (!removed) throw notFound(model.name, 'a delete');
    this.removeMany(model, args);
    return removed;
  }

  removeMany(model: Model, { where }: Args): { count: number } {
    const rows = this.select(model, where);
    const table = this.changeable(model);
    if (table.use !== 'own') askDatabase();
    for (const row of rows) {
      // PostgreSQL also deletes or changes the rows that refer to this one.
      if (this.isReferredTo(model, row.values!)) askDatabase();
      this.replace(table, row, undefined);
    }
    return { count: rows.length };
  }

  private change(model: Model, where: unknown, changes: readonly Change[]): KeptRow[] {
    const rows = this.select(model, where);
    if (changes.length === 0) return rows;
    const table = this.changeable(model);
    for (const { column, operation } of changes) {
      if (table.use === 'shared' && operation === 'set') askDatabase();
      if ([...model.uniques.values()].some((key) => key.includes(column))) askDatabase();
    }
    const conditions = columnsIn(model, where);
    // Only the database knows whether a row that others change all the time still meets a condition.
    if (table.use === 'shared' && conditions.some((column) => !model.key.includes(column))) askDatabase();
    // The save can check only plain values, so the database also has to change rows that were loaded for other conditions.
    if (table.use === 'own' && !table.complete && rows.some(({ saved }) => saved)) askDatabase();
    // Every change of a row changes its update time, whatever it was about.
    const replaced = changes.map(({ column }) => column).filter(({ isUpdatedAt }) => !isUpdatedAt);
    for (const row of rows) {
      const reasons = new Set([...(row.reasons ?? []), ...conditions, ...replaced]);
      this.replace(table, row, changedValues(row.values!, changes), reasons);
    }
    return rows;
  }

  private changeable(model: Model): Table {
    const table = this.tables.get(model)!;
    return table.use === 'copy' ? askDatabase() : table;
  }

  private insert(model: Model, { data, skipDuplicates, select }: Args): Values[] {
    // New rows find a place even if the memory knows nothing else of their table.
    if (!this.tables.has(model)) this.add(new Table(model));
    const table = this.changeable(model);
    const inserted: Values[] = [];
    for (const one of asList<Args>(data)) {
      const values = wholeRow(table, one, select);
      const twin = this.twinKey(table, values, one, skipDuplicates === true);
      if (twin && skipDuplicates) continue;
      if (twin) throw duplicateKey(model.name, twin.map(({ sql }) => sql.replaceAll('"', '')));
      const row: KeptRow = {};
      table.rows.push(row);
      this.replace(table, row, values);
      inserted.push(values);
    }
    return inserted;
  }

  private replace(table: Table, row: KeptRow, values: Values | undefined, reasons = row.reasons): void {
    this.history.push([table, row, { values: row.values, reasons: row.reasons }]);
    Object.assign(row, { values, reasons });
  }

  /**
   * A key that another row has already. If there is none, that has to be certain. But a made-up id is always new, also if the
   * caller has made it up, unless it expects twins.
   */
  private twinKey(table: Table, values: Values, given: Args, expectsTwins: boolean): readonly Column[] | undefined {
    for (const key of table.model.uniques.values()) {
      const texts = key.map(({ index }) => values[index]);
      if (texts.includes(null)) continue;
      if (table.rows.some((row) => row.values && isAt(key, texts)(row))) return key;
      const isNew = key.some(({ name, default: value }) => given[name] === undefined || (isArgs(value) && !expectsTwins));
      if (!isNew && !this.hasAll(table, new Map(key.map((column, i) => [column, [texts[i]!]])))) askDatabase();
    }
    return undefined;
  }

  /** Whether another row refers to this one, in memory or still in the database. */
  private isReferredTo(model: Model, target: Values): boolean {
    return [...model.fields.values()].some((field) => {
      if (field.kind !== 'relation' || field.isOwner) return false;
      const texts = field.here.map(({ index }) => target[index]);
      return this.tables.get(field.target)?.rows
        .some(({ values, saved }) => values && (has(values, field.there, texts) || has(saved, field.there, texts)));
    });
  }
}

function has(values: Values | undefined, columns: readonly Column[], texts: Values): boolean {
  return values !== undefined && columns.every(({ index }, i) => values[index] === texts[i]);
}

/** Whether a row has these values, or had them before it was deleted. */
function isAt(columns: readonly Column[], texts: Values): (row: KeptRow) => boolean {
  return ({ values, saved }) => has(values ?? saved, columns, texts);
}

function columnOf(model: Model, name: string): Column {
  const field = model.fields.get(name);
  return field?.kind === 'column' ? field : askDatabase();
}

/** A new row with all values that PostgreSQL would fill in. */
function wholeRow({ model, complete }: Table, data: Args, select: unknown): Values {
  const row = newRow(model, data);
  // Nobody can read the rows of an incomplete table later on. They can hold long reports, so sorting their keys would be a waste.
  const isRead = ({ name }: Column) => complete !== undefined || !isArgs(select) || Boolean(select[name]);
  return model.columns.map((column) => {
    const text = row.has(column) ? row.get(column)! : fixedDefault(column);
    return column.type === 'Json' && !isRead(column) ? text : asStored(column, text);
  });
}

function changedValues(before: Values, changes: readonly Change[]): Values {
  const values = [...before];
  for (const { column, operation, operand } of changes) {
    const stored = asStored(column, operand);
    values[column.index] = operation === 'set' ? stored : asStored(column, calculated(column, before[column.index], operation, stored!));
  }
  return values;
}

export function calculated({ type }: Column, before: SqlText, operation: string, operand: string): SqlText {
  if (operation !== 'increment' && operation !== 'decrement') return askDatabase();
  if (before === null) return null;
  const isMore = operation === 'increment';
  switch (type) {
    case 'Int':
    case 'Float': return String(isMore ? Number(before) + Number(operand) : Number(before) - Number(operand));
    case 'BigInt': return String(isMore ? BigInt(before) + BigInt(operand) : BigInt(before) - BigInt(operand));
    default: return askDatabase();
  }
}

/** `_count: { _all: true }` or `_sum: { quantity: true }` for the rows of a group. */
function calculateGroup(model: Model, name: string, wanted: unknown, rows: readonly Values[]): unknown {
  if (!isArgs(wanted)) return askDatabase();
  return Object.fromEntries(Object.keys(wanted).filter((field) => wanted[field]).map((field) => {
    if (name === '_count' && field === '_all') return [field, rows.length];
    const { index, type, isRequired } = columnOf(model, field);
    if (name !== '_sum' || type !== 'Int' || !isRequired) return askDatabase();
    return [field, rows.reduce((sum, values) => sum + Number(values[index]), 0)];
  }));
}
