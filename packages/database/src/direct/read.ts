import { invalid, unsupported } from './errors';
import type { Executor } from './executor';
import type { Column, Model } from './model';
import { type Load, type Parent, type Parents, type Row, RowShape } from './rows';
import { type Args, asList, groupedBy, isArgs, orderings, Statement, uniqueValues } from './statement';
import { arrayLiteral, type Decode, type SqlText } from './values';

/** A question for one row needs a complete key of plain values. Anything else could find, change or delete any other row. */
export function checkUnique(model: Model, where: unknown): void {
  let hasKey = false;
  for (const [name, value] of Object.entries(isArgs(where) ? where : {})) {
    if (value === undefined || !model.uniques.has(name)) continue;
    if (value === null || uniqueValues(model, name, value).some(([, part]) => part === undefined || part === null || isArgs(part))) {
      invalid(`Argument \`${name}\`: Invalid value provided. Expected the value of a key.`);
    }
    hasKey = true;
  }
  if (!hasKey) invalid(`Argument \`where\` of type ${model.name}WhereUniqueInput needs at least one unique field.`);
}

/** Like Prisma, cuts a fraction off. */
function numberOfRows(value: unknown): number {
  if (typeof value === 'number' && value >= 0) return Math.trunc(value);
  return invalid('Argument `take` or `skip`: Invalid value provided. Expected a number of rows.');
}

type Range = [take: number | undefined, skip: number];

/** How many rows are wanted at most, and how many are left out before them. */
export function range({ take, skip = 0 }: Args): Range {
  if (Number(take) < 0) unsupported('rows counted from the end');
  return [take === undefined ? undefined : numberOfRows(take), numberOfRows(skip)];
}

/** `LIMIT` and `OFFSET` for rows that are here already. */
export function part<T>(rows: readonly T[], [take, skip]: Range): T[] {
  return rows.slice(skip, take === undefined ? undefined : skip + take);
}

/** Turns an answer into rows and reads the partners that aren't in it. */
export async function buildRows(executor: Executor, shape: RowShape, answer: readonly SqlText[][]): Promise<Row[]> {
  const parents: Parents = new Map();
  const rows = answer.map((values) => shape.read(values, parents)!);
  await attachAll(executor, parents);
  return rows;
}

async function attachAll(executor: Executor, parents: Parents): Promise<void> {
  if (parents.size === 0) return;
  await Promise.all([...parents].flatMap(([shape, found]) => shape.loads.map((load) => attach(executor, load, found))));
}

export async function findMany(executor: Executor, model: Model, args: Args = {}): Promise<Row[]> {
  return find(executor, model, args, false);
}

/** The first row that fits, or null. */
export async function findOne(executor: Executor, model: Model, args: Args): Promise<Row | null> {
  const [row] = await find(executor, model, args, true);
  return row ?? null;
}

async function find(executor: Executor, model: Model, args: Args, onlyOne: boolean): Promise<Row[]> {
  const [most, skip] = range(args);
  const take = onlyOne ? 1 : most;
  const statement = new Statement();
  const alias = statement.alias();
  const shape = new RowShape(statement, model, args, alias, onlyOne);
  const distinct = args.distinct === undefined ? [] : asList<string>(args.distinct)
    .map((name) => statement.columnOnce(alias, model.fields.get(name) as Column));

  let sql = `FROM ${model.table} ${alias}${statement.joins}`;
  const conditions = [statement.conditions(model, args.where, alias)];
  let order = args.orderBy;
  if (args.cursor !== undefined) {
    checkUnique(model, args.cursor);
    // A cursor needs an order in which every row has its own place.
    order ??= model.key.map((column) => ({ [column.name]: 'asc' }));
    conditions.push(statement.fromCursor(model, args.cursor as Args, order, alias));
  }
  const where = conditions.filter(Boolean).join(' AND ');
  if (where) sql += ` WHERE ${where}`;
  sql += statement.orderBy(model, order, alias);
  if (distinct.length === 0) sql += limit(statement, take, skip);

  const answer = await executor.read(`SELECT ${statement.columns.join(',')} ${sql}`, statement.values);
  let { rows } = answer;
  if (distinct.length > 0) {
    const seen = new Set<string>();
    rows = part(rows.filter((values) => {
      const key = JSON.stringify(distinct.map((index) => values[index]));
      return !seen.has(key) && seen.add(key);
    }), [take, skip]);
  }
  return buildRows(executor, shape, rows);
}

function limit(statement: Statement, take: number | undefined, skip: number): string {
  return (take === undefined ? '' : ` LIMIT ${statement.parameter(String(take))}`)
    + (skip > 0 ? ` OFFSET ${statement.parameter(String(skip))}` : '');
}

/** Reads the partners of all parents with one statement and puts them into their rows. */
async function attach(executor: Executor, { relation, args = {}, links }: Load, parents: readonly Parent[]): Promise<void> {
  const { target, there, isList } = relation;
  if (args.cursor || args.distinct) unsupported(`this selection of ${relation.name}`);
  const keyOf = (values: readonly SqlText[], indexes: readonly number[]) => {
    const key = indexes.map((index) => values[index]);
    return key.includes(null) ? undefined : key.length === 1 ? key[0]! : JSON.stringify(key);
  };
  const wanted = new Map<string, readonly SqlText[]>();
  for (const { values } of parents) {
    const key = keyOf(values, links);
    if (key !== undefined) wanted.set(key, links.map((index) => values[index]));
  }

  const [take, skip] = range(args);
  let groups = new Map<string, SqlText[][]>();
  const statement = new Statement();
  const alias = statement.alias();
  const shape = new RowShape(statement, target, args, alias, false);
  if (wanted.size > 0) {
    const ends = there.map((column) => statement.columnOnce(alias, column));
    const keys = [...wanted.values()];
    const conditions = [
      linkConditions(statement, there, keys, alias),
      statement.conditions(target, args.where, alias),
    ].filter(Boolean).join(' AND ');
    let sql = `SELECT ${statement.columns.join(',')} FROM ${target.table} ${alias} WHERE ${conditions}`;
    sql += statement.orderBy(target, args.orderBy, alias);
    if (keys.length === 1) sql += limit(statement, take, skip);
    const { rows } = await executor.read(sql, statement.values);
    groups = groupedBy(rows, (values) => keyOf(values, ends)!);
    if (keys.length > 1 && (skip > 0 || take !== undefined)) {
      for (const [key, group] of groups) groups.set(key, part(group, [take, skip]));
    }
  }

  // Each parent gets objects of its own, even if several have the same partner.
  const nested: Parents = new Map();
  for (const { row, values } of parents) {
    const group = groups.get(keyOf(values, links) ?? '') ?? [];
    const partners = group.map((partner) => shape.read(partner, nested));
    row[relation.name] = isList ? partners : partners[0] ?? null;
  }
  await attachAll(executor, nested);
}

function linkConditions(statement: Statement, there: readonly Column[], keys: readonly (readonly SqlText[])[], alias: string): string {
  if (there.length === 1) {
    const sql = `${alias}.${there[0].sql}`;
    if (keys.length === 1) return `${sql}=${statement.parameter(keys[0][0])}`;
    return `${sql}=ANY(${statement.parameter(arrayLiteral(keys.map(([key]) => key)))})`;
  }
  const choices = keys.map((key) =>
    `(${there.map((column, i) => `${alias}.${column.sql}=${statement.parameter(key[i])}`).join(' AND ')})`);
  return `(${choices.join(' OR ')})`;
}

export async function count(executor: Executor, model: Model, { where }: Args): Promise<number> {
  const statement = new Statement();
  const alias = statement.alias();
  const sql = `SELECT COUNT(*) FROM ${model.table} ${alias}${statement.where(model, where, alias)}`;
  const { rows: [[number]] } = await executor.read(sql, statement.values);
  return Number(number);
}

export async function groupBy(executor: Executor, model: Model, args: Args): Promise<Row[]> {
  const { by, where, orderBy, ...calculations } = args;
  const statement = new Statement();
  const alias = statement.alias();
  type Read = (values: readonly SqlText[]) => unknown;
  const read = (sql: string, decode: Decode): Read => {
    const index = statement.calculation(sql);
    return (values) => {
      const text = values[index];
      return text === null ? null : decode(text);
    };
  };

  const fields: [string, Read][] = [];
  for (const [name, wanted] of Object.entries(calculations)) {
    if (!wanted) continue;
    if (!isArgs(wanted)) {
      fields.push([name, read('COUNT(*)', Number)]);
      continue;
    }
    const parts = Object.keys(wanted).filter((part) => wanted[part]).map((part): [string, Read] => {
      const column = model.fields.get(part) as Column | undefined;
      const sql = `${name.slice(1)}(${column ? `${alias}.${column.sql}` : '*'})`;
      return [part, read(sql, name === '_count' ? Number : column!.decode)];
    });
    fields.push([name, (values) => Object.fromEntries(parts.map(([part, value]) => [part, value(values)]))]);
  }
  const groups = asList<string>(by).map((name) => {
    const column = model.fields.get(name) as Column;
    const sql = `${alias}.${column.sql}`;
    fields.push([name, read(sql, column.decode)]);
    return sql;
  });
  if (orderings(orderBy).some(([name]) => model.fields.get(name)?.kind !== 'column')) unsupported('this order of groups');

  const tail = `${statement.where(model, where, alias)} GROUP BY ${groups.join(',')}${statement.orderBy(model, orderBy, alias)}`;
  const { rows } = await executor.read(`SELECT ${statement.columns.join(',')} FROM ${model.table} ${alias}${tail}`, statement.values);
  return rows.map((values) => Object.fromEntries(fields.map(([name, value]) => [name, value(values)])));
}
