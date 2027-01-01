import { invalid, unsupported } from './errors';
import type { Column, Model, Relation } from './model';
import { type Args, checkArguments, isArgs, type Statement } from './statement';
import type { SqlText } from './values';

export type Row = Record<string, unknown>;

/** What a call can say about the fields of its answer, about the row that it looks for, and about several rows. */
export const FIELD_ARGUMENTS = ['select', 'include'];
export const FIND_ONE_ARGUMENTS = [...FIELD_ARGUMENTS, 'where', 'orderBy', 'cursor', 'skip', 'distinct'];
export const FIND_ARGUMENTS = [...FIND_ONE_ARGUMENTS, 'take'];

/** A row in the answer that still needs the partners of a relation. */
export interface Parent {
  readonly row: Row;
  readonly values: readonly SqlText[];
}

export type Parents = Map<RowShape, Parent[]>;

/** A relation that is read with a statement of its own, once the rows are there. */
export interface Load {
  readonly relation: Relation;
  readonly args: Args | undefined;
  /** Where the answer has the values that lead to the partners. */
  readonly links: readonly number[];
}

interface Field {
  readonly name: string;
  readonly read: (values: readonly SqlText[], parents: Parents) => unknown;
}

/** Which columns of an answer make up a row, and what belongs into it besides. The fields have the same order as in Prisma. */
export class RowShape {
  readonly loads: Load[] = [];
  private readonly fields: Field[] = [];
  /** A column that is never empty in a row that exists. Only a joined partner needs it. */
  private proof = -1;

  /**
   * Adds everything the caller wants from a table to the statement. With `join`, single partners come along in the same
   * statement. That is best for one row. For many rows the same partner would be sent again and again.
   */
  constructor(
    private readonly statement: Statement,
    model: Model,
    args: Args | undefined,
    private readonly alias: string,
    private readonly join: boolean,
    isPartner = false,
  ) {
    if (args?.select && args.include) invalid('Please either use `include` or `select`, but not both at the same time.');
    if (isPartner) this.proof = statement.column(alias, model.key[0]);
    const select = args?.select as Args | undefined;
    if (!select) for (const column of model.columns) this.addColumn(column);
    for (const [name, wanted] of Object.entries(select ?? (args?.include as Args | undefined) ?? {})) {
      if (!wanted) continue;
      const field = model.fields.get(name);
      if (field?.kind === 'column') this.addColumn(field);
      else if (field) this.addPartners(field, isArgs(wanted) ? wanted : undefined);
      else if (name === '_count') this.addCounts(model, wanted);
      else unsupported(`${model.name}.${name}`);
    }
  }

  /** Builds the row. It is noted in `parents` if some of its partners still have to be read. */
  read(values: readonly SqlText[], parents: Parents): Row | null {
    if (this.proof >= 0 && values[this.proof] === null) return null;
    const row: Row = {};
    for (const { name, read } of this.fields) row[name] = read(values, parents);
    if (this.loads.length > 0) {
      const others = parents.get(this);
      if (others) others.push({ row, values });
      else parents.set(this, [{ row, values }]);
    }
    return row;
  }

  private addColumn(column: Column): void {
    const index = this.statement.column(this.alias, column);
    const { name, decode } = column;
    this.fields.push({
      name,
      read: (values) => {
        const text = values[index];
        return text === null ? null : decode(text);
      },
    });
  }

  private addPartners(relation: Relation, args: Args | undefined): void {
    const { statement, alias } = this;
    const { name, target, here } = relation;
    if (args) checkArguments(args, FIND_ARGUMENTS, `the selection of ${name}`);
    if (this.join && !relation.isList) {
      const inner = statement.alias();
      const more = statement.conditions(target, args?.where, inner);
      statement.joins += ` LEFT JOIN ${target.table} ${inner} ON ${statement.link(relation, alias, inner)}${more && ` AND ${more}`}`;
      const shape = new RowShape(statement, target, args, inner, true, true);
      this.fields.push({ name, read: (values, parents) => shape.read(values, parents) });
      return;
    }
    this.loads.push({ relation, args, links: here.map((column) => statement.columnOnce(alias, column)) });
    // This only keeps the place among the fields until the partners are there.
    this.fields.push({ name, read: () => null });
  }

  private addCounts(model: Model, wanted: unknown): void {
    const { statement, alias } = this;
    const counts = countedRelations(model, wanted).map(([relation, where]) => {
      const inner = statement.alias();
      const more = statement.conditions(relation.target, where, inner);
      const partners = `${relation.target.table} ${inner} WHERE ${statement.link(relation, alias, inner)}${more && ` AND ${more}`}`;
      return { name: relation.name, index: statement.calculation(`(SELECT COUNT(*) FROM ${partners})`) };
    });
    this.fields.push({
      name: '_count',
      read: (values) => Object.fromEntries(counts.map(({ name, index }) => [name, Number(values[index])])),
    });
  }
}

/**
 * Puts the partners into the rows of their parents, and returns those that still need partners themselves. Each parent gets
 * objects of its own, even if several have the same partner.
 */
export function putPartners(
  { name, isList }: Relation,
  shape: RowShape,
  parents: readonly Parent[],
  partnersOf: (parent: Parent) => readonly (readonly SqlText[])[],
): Parents {
  const nested: Parents = new Map();
  for (const parent of parents) {
    const partners = partnersOf(parent).map((values) => shape.read(values, nested));
    parent.row[name] = isList ? partners : partners[0] ?? null;
  }
  return nested;
}

/** `_count: true` counts every list, `_count: { select: { items: { where } } }` only the named ones. */
function countedRelations(model: Model, wanted: unknown): [Relation, unknown][] {
  const lists = [...model.fields.values()].filter((field): field is Relation => field.kind === 'relation' && field.isList);
  if (!isArgs(wanted)) return lists.map((relation) => [relation, undefined]);
  return Object.entries((wanted.select ?? {}) as Args)
    .filter(([, chosen]) => chosen)
    .map(([name, chosen]) => [
      lists.find((relation) => relation.name === name) ?? unsupported(`the count of ${model.name}.${name}`),
      isArgs(chosen) ? chosen.where : undefined,
    ]);
}
