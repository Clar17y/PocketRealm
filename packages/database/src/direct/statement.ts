import { Prisma } from '@prisma/client';
import { invalid, unsupported } from './errors';
import type { Column, Model, Relation } from './model';
import { arrayLiteral, encode, isMissing, type SqlText } from './values';

/** The arguments of a Prisma call, or a part of them. The generated types have checked them where they are written. */
export type Args = Readonly<Record<string, unknown>>;

/** For the places where Prisma takes one or several. */
export function asList<T>(value: unknown): readonly T[] {
  return (Array.isArray(value) ? value : [value]) as T[];
}

export function groupedBy<T, K>(items: readonly T[], keyOf: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

export function isArgs(value: unknown): value is Args {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    && !(value instanceof Date) && !Prisma.Decimal.isDecimal(value);
}

/** Nothing may be ignored: if somebody misspells `where`, a deletion would take every row. */
export function checkArguments(args: Args, known: readonly string[], call: string): void {
  if (!isArgs(args)) invalid(`Invalid arguments for ${call}.`);
  for (const [name, value] of Object.entries(args)) {
    if (value !== undefined && !known.includes(name)) unsupported(`\`${name}\` in ${call}`);
  }
}

/** The keys of a unique group of columns, for example playerId_zoneId. */
export function uniqueValues(model: Model, name: string, value: unknown): [Column, unknown][] {
  const columns = model.uniques.get(name) ?? unsupported(`${model.name}.${name} in a condition`);
  if (columns.length === 1) return [[columns[0], value]];
  return columns.map((column) => [column, (value as Args)[column.name]]);
}

/** A statement while it is put together: its parameters, its columns and the names of its tables. */
export class Statement {
  readonly values: SqlText[] = [];
  readonly columns: string[] = [];
  joins = '';
  private aliases = 0;

  alias(): string {
    return `t${this.aliases++}`;
  }

  /** Adds a parameter and returns its place, for example $3. */
  parameter(value: SqlText): string {
    return `$${this.values.push(value)}`;
  }

  /** Adds something calculated to the answer and returns its index. */
  calculation(sql: string): number {
    return this.columns.push(sql) - 1;
  }

  /** Adds a column of a table to the answer and returns its index. */
  column(alias: string, { sql }: Column): number {
    return this.calculation(`${alias}.${sql}`);
  }

  /** The index of a column that may be in the answer already. */
  columnOnce(alias: string, column: Column): number {
    const index = this.columns.indexOf(`${alias}.${column.sql}`);
    return index >= 0 ? index : this.column(alias, column);
  }

  /** `there.a = here.b AND ...` */
  link(relation: Relation, here: string, there: string): string {
    return relation.there.map((column, i) => `${there}.${column.sql}=${here}.${relation.here[i].sql}`).join(' AND ');
  }

  // -------------------------------------------------------------------------
  // Conditions
  // -------------------------------------------------------------------------

  where(model: Model, where: unknown, alias: string): string {
    const parts = this.conditions(model, where, alias);
    return parts ? ` WHERE ${parts}` : '';
  }

  /**
   * The conditions on one table, or an empty text if there are none. Like in Prisma, `undefined` is no condition, and
   * nothing fits an OR without choices, except inside of another AND, OR or NOT (`isNested`), where it is ignored.
   * Anything else that isn't a condition is refused, because without conditions a change or a deletion takes every row.
   */
  conditions(model: Model, where: unknown, alias: string, isNested = false): string {
    if (where === undefined && !isNested) return '';
    if (!isArgs(where)) return invalid(`Argument \`where\`: Invalid value provided. Expected ${model.name}WhereInput.`);
    const parts: string[] = [];
    for (const [key, value] of Object.entries(where)) {
      if (value === undefined) continue;
      const field = model.fields.get(key);
      if (field?.kind === 'column') parts.push(this.compare(field, value, `${alias}.${field.sql}`));
      else if (field) parts.push(this.related(field, value as Args | null, alias));
      else if (key === 'AND' || key === 'OR' || key === 'NOT') {
        const inner = asList(value).map((one) => this.conditions(model, one, alias, true)).filter(Boolean);
        if (key === 'AND') parts.push(...inner);
        else if (key === 'NOT') parts.push(...inner.map((one) => `NOT (${one})`));
        else if (inner.length > 0) parts.push(`(${inner.join(' OR ')})`);
        else if (!isNested) parts.push('FALSE');
      } else {
        for (const [column, part] of uniqueValues(model, key, value)) {
          parts.push(`${alias}.${column.sql}=${this.parameter(encode(column, part))}`);
        }
      }
    }
    return parts.filter(Boolean).join(' AND ');
  }

  private compare(column: Column, value: unknown, sql: string): string {
    if (column.type === 'Json' || column.isList) return unsupported(`a condition on ${column.name}`);
    if (!isArgs(value)) return this.operation(column, sql, 'equals', value, false);
    const { mode, ...operations } = value;
    const insensitive = mode === 'insensitive';
    const parts: string[] = [];
    for (const [operation, operand] of Object.entries(operations)) {
      if (operand === undefined) continue;
      parts.push(this.operation(column, sql, operation, operand, insensitive));
    }
    return parts.join(' AND ');
  }

  private operation(column: Column, sql: string, operation: string, operand: unknown, insensitive: boolean): string {
    if (isMissing(operand)) {
      if (column.isRequired) return invalid(`Argument \`${column.name}\` must not be null.`);
      if (operation === 'equals') return `${sql} IS NULL`;
      if (operation === 'not') return `${sql} IS NOT NULL`;
      return unsupported(`null for ${operation}`);
    }
    const parameter = () => this.parameter(encode(column, operand));
    const pattern = (before: string, after: string) =>
      `${sql} ${insensitive ? 'ILIKE' : 'LIKE'} ${this.parameter(`${before}${encode(column, operand)}${after}`)}`;
    switch (operation) {
      case 'contains': return pattern('%', '%');
      case 'startsWith': return pattern('', '%');
      case 'endsWith': return pattern('%', '');
      case 'equals': return insensitive ? pattern('', '') : `${sql}=${parameter()}`;
    }
    if (insensitive) return unsupported(`${operation} without regard to case`);
    switch (operation) {
      case 'not': return isArgs(operand) ? unsupported('conditions inside of "not"') : `${sql}<>${parameter()}`;
      case 'in': return `${sql}=ANY(${this.parameter(this.list(column, operand))})`;
      case 'notIn': return `${sql}<>ALL(${this.parameter(this.list(column, operand))})`;
      case 'lt': return `${sql}<${parameter()}`;
      case 'lte': return `${sql}<=${parameter()}`;
      case 'gt': return `${sql}>${parameter()}`;
      case 'gte': return `${sql}>=${parameter()}`;
      default: return unsupported(`the condition ${operation}`);
    }
  }

  private list(column: Column, operand: unknown): string {
    const wrong = () => invalid(`Argument \`${column.name}\`: Invalid value provided. Expected a list of values.`);
    return arrayLiteral(Array.isArray(operand) ? operand.map((item) => encode(column, item) ?? wrong()) : wrong());
  }

  private related(relation: Relation, value: Args | null, alias: string): string {
    const inner = this.alias();
    const partner = `SELECT 1 FROM ${relation.target.table} ${inner} WHERE ${this.link(relation, alias, inner)}`;
    const exists = (conditions: string) => `EXISTS (${partner}${conditions && ` AND ${conditions}`})`;
    const about = (where: unknown) => this.conditions(relation.target, where, inner);
    const missing = () => (relation.isRequired ? invalid(`Argument \`${relation.name}\` must not be null.`) : `NOT ${exists('')}`);

    if (value === null) return missing();
    if (!relation.isList && !('is' in value) && !('isNot' in value)) {
      const conditions = about(value);
      return conditions && exists(conditions);
    }
    const parts = Object.entries(value).filter(([, where]) => where !== undefined).map(([operation, where]) => {
      switch (operation) {
        case 'is': return where === null ? missing() : exists(about(where));
        case 'some': return exists(about(where));
        case 'none': return `NOT ${exists(about(where))}`;
        case 'every': {
          // No partner breaks the conditions. Without conditions there is nothing to break.
          const conditions = about(where);
          return conditions && `NOT ${exists(`NOT (${conditions})`)}`;
        }
        default: return unsupported(`the condition "${operation}" on ${relation.name}`);
      }
    });
    return parts.filter(Boolean).join(' AND ');
  }

  // -------------------------------------------------------------------------
  // Order
  // -------------------------------------------------------------------------

  /** ` ORDER BY ...`, or an empty text. */
  orderBy(model: Model, orderBy: unknown, alias: string): string {
    const parts = orderings(orderBy).map(([name, direction]) => {
      const field = model.fields.get(name) ?? unsupported(`the order by ${name}`);
      if (field.kind === 'column') return `${alias}.${field.sql} ${directionSql(direction)}`;
      const [[innerName, innerDirection], ...others] = orderings(direction);
      const column = field.target.fields.get(innerName);
      if (field.isList || others.length > 0 || column?.kind !== 'column') return unsupported(`the order by ${name}`);
      const inner = this.alias();
      const partner = `SELECT ${inner}.${column.sql} FROM ${field.target.table} ${inner} WHERE ${this.link(field, alias, inner)}`;
      return `(${partner}) ${directionSql(innerDirection)}`;
    });
    return parts.length > 0 ? ` ORDER BY ${parts.join(',')}` : '';
  }

  /** The rows from the one with the cursor on, in the given order. Without a value a row has no place in it. */
  fromCursor(model: Model, cursor: Args, orderBy: unknown, alias: string): string {
    const orders = orderings(orderBy).map(([name, direction]) => {
      const column = model.fields.get(name);
      if (column?.kind !== 'column' || !column.isRequired || typeof direction !== 'string') return unsupported('a cursor with this order');
      const inner = this.alias();
      const start = `(SELECT ${inner}.${column.sql} FROM ${model.table} ${inner}${this.where(model, cursor, inner)})`;
      return { sql: `${alias}.${column.sql}`, sign: direction === 'desc' ? '<' : '>', start };
    });
    // a > x OR (a = x AND b >= y)
    const parts = orders.map(({ sql, sign, start }, i) => {
      const before = orders.slice(0, i).map((one) => `${one.sql}=${one.start}`);
      return [...before, `${sql}${sign}${i === orders.length - 1 ? '=' : ''}${start}`].join(' AND ');
    });
    return `(${parts.map((part) => `(${part})`).join(' OR ')})`;
  }
}

/** [{ a: 'asc' }, { b: 'desc' }] as pairs of name and direction. */
export function orderings(orderBy: unknown = []): [string, unknown][] {
  return asList<Args>(orderBy)
    .flatMap((one) => Object.entries(one))
    .filter(([, direction]) => direction !== undefined);
}

function directionSql(direction: unknown): string {
  const { sort, nulls } = isArgs(direction) ? direction : { sort: direction, nulls: undefined };
  if (sort !== 'asc' && sort !== 'desc') return unsupported('this order');
  return nulls === 'first' || nulls === 'last' ? `${sort} NULLS ${nulls}` : sort;
}
