import { randomBytes, randomUUID } from 'node:crypto';
import { invalid, notFound, unsupported } from './errors';
import type { Executor } from './executor';
import type { Column, Model, Relation } from './model';
import { buildRows, findOne } from './read';
import { type Row, RowShape } from './rows';
import { type Args, asList, isArgs, Statement, uniqueValues } from './statement';
import { arrayLiteral, encode, type SqlText } from './values';

export type NewRow = ReadonlyMap<Column, SqlText>;

interface BatchResult {
  count: number;
}

// ---------------------------------------------------------------------------
// New rows
// ---------------------------------------------------------------------------

let cuids = 0;

/** The same form as Prisma's cuid(): the time, a counter and random digits. */
function cuid(): string {
  cuids = (cuids + 1) % 36 ** 4;
  return `c${Date.now().toString(36)}${cuids.toString(36).padStart(4, '0')}${randomBytes(6).toString('hex')}`;
}

/** The defaults that Prisma fills in. All others are in the database. */
function generated(column: Column, now: string): string | undefined {
  if (column.isUpdatedAt) return now;
  switch (isArgs(column.default) && column.default.name) {
    case 'uuid': return randomUUID();
    case 'cuid': return cuid();
    case 'now': return now;
    default: return undefined;
  }
}

export function newRow(model: Model, data: Args): NewRow {
  const row = new Map<Column, SqlText>();
  for (const [name, value] of Object.entries(data)) {
    if (value === undefined) continue;
    const column = model.fields.get(name);
    if (column?.kind !== 'column') return unsupported(`${model.name}.${name} in this new row`);
    row.set(column, encode(column, column.isList && isArgs(value) ? value.set : value));
  }
  const now = new Date().toISOString();
  for (const column of model.columns) {
    if (row.has(column)) continue;
    const value = generated(column, now);
    if (value !== undefined) row.set(column, value);
    else if (column.isRequired && !column.isList && column.default === undefined) invalid(`Argument \`${column.name}\` is missing.`);
  }
  return row;
}

/** Separates the values of a new row from new rows of other tables that belong to it. */
function splitData(model: Model, data: Args): { own: Args; related: [Relation, readonly Args[]][] } {
  const own: Record<string, unknown> = {};
  const related: [Relation, readonly Args[]][] = [];
  for (const [name, value] of Object.entries(data)) {
    const field = model.fields.get(name);
    if (field?.kind === 'relation' && isArgs(value) && value.create !== undefined && Object.keys(value).length === 1) {
      related.push([field, asList<Args>(value.create)]);
    } else {
      own[name] = value;
    }
  }
  return { own, related };
}

/** `INSERT INTO ... VALUES (...)` */
export function insertOne(statement: Statement, model: Model, row: NewRow, alias: string): string {
  const columns = [...row.keys()].map((column) => column.sql);
  const values = [...row.values()].map((value) => statement.parameter(value));
  return `INSERT INTO ${model.table} AS ${alias} (${columns.join(',')}) VALUES (${values.join(',')})`;
}

/** Inserts any number of rows with the same text, so PostgreSQL has to plan it only once: each column is one list. */
export function insertMany(statement: Statement, model: Model, rows: readonly NewRow[], alias: string): string {
  const columns = model.columns.filter((column) => rows.some((row) => row.has(column)));
  const lists = columns.map((column) => {
    const missing = rows.every((row) => row.has(column)) ? null : fixedDefault(column);
    return statement.parameter(arrayLiteral(rows.map((row) => (row.has(column) ? row.get(column)! : missing))));
  });
  return `INSERT INTO ${model.table} AS ${alias} (${columns.map((column) => column.sql).join(',')}) `
    + `SELECT ${columns.map(valueInTable).join(',')} FROM ${tableOf(lists)}`;
}

/** Lists of the same length as a table in which each list is a column. */
export function tableOf(lists: readonly string[]): string {
  return `unnest(${lists.map((list) => `${list}::text[]`).join(',')}) AS v(${lists.map((_, i) => `v${i}`).join(',')})`;
}

/** What a row of such a table has for this column. */
export function valueInTable({ sqlType, isList }: Column, index: number): string {
  return `v${index}::${sqlType}${isList ? '[]' : ''}`;
}

/** The value for a new row that leaves out a column. */
export function fixedDefault({ name, default: value }: Column): SqlText {
  if (value === undefined) return null;
  if (Array.isArray(value)) return arrayLiteral(value.map(String));
  return isArgs(value) ? unsupported(`rows with and without ${name}`) : String(value);
}

/** Runs a statement that returns its rows. If they need partners, those are read in the same transaction. */
async function returning(executor: Executor, model: Model, statement: Statement, shape: RowShape, sql: string): Promise<Row[]> {
  const run = async (inside: Executor) => {
    const answer = await inside.write(`${sql} RETURNING ${statement.columns.join(',')}`, statement.values);
    return buildRows(inside, shape, answer.rows);
  };
  return shape.loads.length > 0 ? executor.atomic(run) : run(executor);
}

export async function create(executor: Executor, model: Model, args: Args): Promise<Row> {
  const { own, related } = splitData(model, args.data as Args);
  if (related.length === 0) {
    const statement = new Statement();
    const alias = statement.alias();
    const shape = new RowShape(statement, model, args, alias, false);
    const insert = insertOne(statement, model, newRow(model, own), alias);
    const [created] = await returning(executor, model, statement, shape, insert);
    return created;
  }
  return executor.atomic(async (inside) => {
    // Rows that this one refers to have to be there first. Rows that refer to this one come afterwards.
    const links: Record<string, unknown> = {};
    for (const [relation, [data]] of related.filter(([{ isOwner }]) => isOwner)) {
      const partner = await create(inside, relation.target, { data });
      relation.here.forEach((column, i) => { links[column.name] = partner[relation.there[i].name]; });
    }
    const row = await create(inside, model, { data: { ...own, ...links } });
    for (const [relation, data] of related.filter(([{ isOwner }]) => !isOwner)) {
      const link = Object.fromEntries(relation.there.map((column, i) => [column.name, row[relation.here[i].name]]));
      await createMany(inside, relation.target, { data: data.map((one) => ({ ...one, ...link })) });
    }
    const { select, include } = args;
    return (await findOne(inside, model, { where: keyOf(model, row), select, include }))!;
  });
}

function keyOf(model: Model, row: Row): Args {
  return Object.fromEntries(model.key.map((column) => [column.name, row[column.name]]));
}

export async function createMany(executor: Executor, model: Model, args: Args): Promise<BatchResult> {
  const rows = newRows(model, args.data);
  if (rows.length === 0) return { count: 0 };
  const statement = new Statement();
  const sql = insertMany(statement, model, rows, statement.alias()) + onConflict(args);
  const answer = await executor.write(sql, statement.values);
  return { count: answer.rowCount ?? 0 };
}

export async function createManyAndReturn(executor: Executor, model: Model, args: Args): Promise<Row[]> {
  const rows = newRows(model, args.data);
  if (rows.length === 0) return [];
  const statement = new Statement();
  const alias = statement.alias();
  const shape = new RowShape(statement, model, args, alias, false);
  return returning(executor, model, statement, shape, insertMany(statement, model, rows, alias) + onConflict(args));
}

function newRows(model: Model, data: unknown): NewRow[] {
  return asList<Args>(data).map((one) => newRow(model, one));
}

function onConflict(args: Args): string {
  return args.skipDuplicates ? ' ON CONFLICT DO NOTHING' : '';
}

// ---------------------------------------------------------------------------
// Changes
// ---------------------------------------------------------------------------

const CALCULATIONS: Record<string, string> = { increment: '+', decrement: '-', multiply: '*', divide: '/' };

/** What happens to a column. */
export interface Change {
  readonly column: Column;
  /** `set`, or what is calculated with the old value. */
  readonly operation: string;
  readonly operand: SqlText;
}

export function changesOf(model: Model, data: Args): Change[] {
  const changes: Change[] = [];
  for (const [name, value] of Object.entries(data)) {
    if (value === undefined) continue;
    const column = model.fields.get(name);
    if (column?.kind !== 'column') return unsupported(`a change of ${model.name}.${name}`);
    const isValue = column.type === 'Json' || !isArgs(value);
    const operations = Object.entries(isValue ? { set: value } : value).filter(([, operand]) => operand !== undefined);
    if (operations.length !== 1) invalid(`Argument \`${name}\`: Invalid value provided. Expected a value or one calculation.`);
    const [[operation, operand]] = operations;
    const isCalculation = operation in CALCULATIONS;
    if (!isCalculation && operation !== 'set') return unsupported(`${operation} for ${model.name}.${name}`);
    const text = encode(column, operand);
    if (isCalculation && text === null) invalid(`Argument \`${operation}\` must not be null.`);
    changes.push({ column, operation, operand: text });
  }
  if (changes.length > 0) {
    for (const column of model.columns) {
      if (column.isUpdatedAt && data[column.name] === undefined) {
        changes.push({ column, operation: 'set', operand: new Date().toISOString() });
      }
    }
  }
  return changes;
}

/** `a=$1,b=t0.b+$2`, or an empty text if nothing changes. */
function assignments(statement: Statement, model: Model, data: Args, alias: string): string {
  return changesOf(model, data).map(({ column: { sql }, operation, operand }) => {
    const before = operation === 'set' ? '' : `${alias}.${sql}${CALCULATIONS[operation]}`;
    return `${sql}=${before}${statement.parameter(operand)}`;
  }).join(',');
}

export async function update(executor: Executor, model: Model, args: Args): Promise<Row> {
  const statement = new Statement();
  const alias = statement.alias();
  const shape = new RowShape(statement, model, args, alias, false);
  const changes = assignments(statement, model, args.data as Args, alias);
  const where = statement.where(model, args.where, alias);
  const row = changes
    ? (await returning(executor, model, statement, shape, `UPDATE ${model.table} ${alias} SET ${changes}${where}`))[0]
    : await findOne(executor, model, args);
  if (!row) throw notFound(model.name, 'an update');
  return row;
}

export async function updateMany(executor: Executor, model: Model, args: Args): Promise<BatchResult> {
  const statement = new Statement();
  const alias = statement.alias();
  const changes = assignments(statement, model, args.data as Args, alias);
  if (!changes) return { count: 0 };
  const sql = `UPDATE ${model.table} ${alias} SET ${changes}${statement.where(model, args.where, alias)}`;
  const answer = await executor.write(sql, statement.values);
  return { count: answer.rowCount ?? 0 };
}

export async function upsert(executor: Executor, model: Model, args: Args): Promise<Row> {
  const { own, related } = splitData(model, args.create as Args);
  const row = related.length === 0 ? newRow(model, own) : undefined;
  const target = row && conflictTarget(model, args.where as Args, row);
  const { where, select, include } = args;
  if (!row || !target) {
    return executor.atomic(async (inside) => (await findOne(inside, model, { where })
      ? update(inside, model, { where, data: args.update, select, include })
      : create(inside, model, { data: args.create, select, include })));
  }
  const statement = new Statement();
  const alias = statement.alias();
  const shape = new RowShape(statement, model, args, alias, false);
  const insert = insertOne(statement, model, row, alias);
  let changes = assignments(statement, model, args.update as Args, alias);
  if (!changes) {
    // Usually the row is there and nothing has to be written.
    const found = await findOne(executor, model, { where, select, include });
    if (found) return found;
    // If somebody else is faster now, this change of nothing makes PostgreSQL return their row.
    changes = `${target[0].sql}=${alias}.${target[0].sql}`;
  }
  const conflict = `ON CONFLICT (${target.map((column) => column.sql).join(',')}) DO UPDATE SET ${changes}`;
  const [saved] = await returning(executor, model, statement, shape, `${insert} ${conflict}`);
  return saved;
}

/** Under the same condition as Prisma, PostgreSQL decides itself between a new row and a change: the caller looks for the very key that the new row would have. */
function conflictTarget(model: Model, where: Args, row: NewRow): readonly Column[] | undefined {
  const [[name, value], ...others] = Object.entries(where).filter(([, wanted]) => wanted !== undefined);
  if (others.length > 0 || !model.uniques.has(name)) return undefined;
  const key = uniqueValues(model, name, value);
  return key.every(([column, part]) => row.get(column) === encode(column, part)) ? key.map(([column]) => column) : undefined;
}

// ---------------------------------------------------------------------------
// Deletions
// ---------------------------------------------------------------------------

export async function remove(executor: Executor, model: Model, args: Args): Promise<Row> {
  const statement = new Statement();
  const alias = statement.alias();
  const shape = new RowShape(statement, model, args, alias, false);
  if (shape.loads.length > 0) {
    // The partners can disappear together with the row, so they are read first.
    return executor.atomic(async (inside) => {
      const found = await findOne(inside, model, args);
      await remove(inside, model, { where: args.where });
      return found!;
    });
  }
  const sql = `DELETE FROM ${model.table} ${alias}${statement.where(model, args.where, alias)}`;
  const [removed] = await returning(executor, model, statement, shape, sql);
  if (!removed) throw notFound(model.name, 'a delete');
  return removed;
}

export async function removeMany(executor: Executor, model: Model, args: Args): Promise<BatchResult> {
  const statement = new Statement();
  const alias = statement.alias();
  const sql = `DELETE FROM ${model.table} ${alias}${statement.where(model, args.where, alias)}`;
  const answer = await executor.write(sql, statement.values);
  return { count: answer.rowCount ?? 0 };
}
