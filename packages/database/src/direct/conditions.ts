import { unsupported } from './errors';
import type { Column, Model, Relation } from './model';
import { isArgs, orderings, uniqueValues } from './statement';
import { asStored, encode, isMissing, type SqlText } from './values';

/** The values of a row in the order of its table's columns, as PostgreSQL writes them. A change makes a new list. */
export type Values = readonly SqlText[];

/** Some columns with the only values that a row may have there. */
export type AcceptedValues = ReadonlyMap<Column, readonly string[]>;

/** Gives up on an answer from memory. Whatever is rare or wrong goes this way, so the database's rules hold for it. */
export function askDatabase(): never {
  return unsupported('this in memory');
}

// ---------------------------------------------------------------------------
// Conditions
// ---------------------------------------------------------------------------

/** Whether a row fits. */
type Test = (values: Values) => boolean;

/** Finds the partners of a row. */
export type FindPartners = (relation: Relation, values: Values) => readonly Values[];

/** `Statement.conditions` for rows in memory: a test, or nothing if there are no conditions. */
export function testFor(model: Model, where: unknown, findPartners: FindPartners): Test | undefined {
  if (where === undefined) return undefined;
  if (!isArgs(where)) return askDatabase();
  return all(Object.entries(where).flatMap(([key, value]) => {
    if (value === undefined) return [];
    const field = model.fields.get(key);
    if (field?.kind === 'column') return [compare(field, value)];
    if (field) return [related(field, value, findPartners)];
    // This also refuses AND, OR and NOT.
    return uniqueValues(model, key, value).map(([column, part]) => compare(column, part));
  }));
}

function all(tests: readonly (Test | undefined)[]): Test | undefined {
  const real = tests.filter((test) => test !== undefined);
  return real.length > 1 ? (values) => real.every((test) => test(values)) : real[0];
}

function compare(column: Column, value: unknown): Test | undefined {
  if (column.isList || column.type === 'Json' || column.type === 'Decimal') return askDatabase();
  if (!isArgs(value)) return operation(column, 'equals', value);
  return all(Object.entries(value).map(([name, operand]) => (operand === undefined ? undefined : operation(column, name, operand))));
}

function operation(column: Column, name: string, operand: unknown): Test {
  const { index } = column;
  if (isMissing(operand)) {
    if (column.isRequired) return askDatabase();
    if (name === 'equals') return (values) => values[index] === null;
    if (name === 'not') return (values) => values[index] !== null;
    return askDatabase();
  }
  // As in SQL, a missing value is neither equal to another one nor different from it.
  const known = (test: (text: string) => boolean): Test => (values) => {
    const text = values[index];
    return text !== null && test(text);
  };
  // PostgreSQL writes some fractions in another way than JavaScript.
  const same = (text: string) => (column.type === 'Float' ? Number(text) : text);
  switch (name) {
    case 'equals':
    case 'not': {
      if (isArgs(operand)) return askDatabase();
      const wanted = same(textOf(column, operand));
      return known((text) => (same(text) === wanted) === (name === 'equals'));
    }
    case 'in':
    case 'notIn': {
      const wanted = new Set(textsOf(column, operand).map(same));
      if (wanted.size === 0) return () => name === 'notIn';
      return known((text) => wanted.has(same(text)) === (name === 'in'));
    }
  }
  const sortable = sortableBy(column);
  const limit = sortable(textOf(column, operand));
  switch (name) {
    case 'lt': return known((text) => sortable(text) < limit);
    case 'lte': return known((text) => sortable(text) <= limit);
    case 'gt': return known((text) => sortable(text) > limit);
    case 'gte': return known((text) => sortable(text) >= limit);
    default: return askDatabase();
  }
}

function textOf(column: Column, operand: unknown): string {
  return asStored(column, encode(column, operand)) ?? askDatabase();
}

function textsOf(column: Column, operand: unknown): string[] {
  return Array.isArray(operand) ? operand.map((item) => textOf(column, item)) : askDatabase();
}

/**
 * Makes `<` and `>` work as in PostgreSQL. How it sorts texts depends on the language of the database, so only the database
 * can compare them. An order by an id at the end never gets that far if the values before it are all different.
 */
function sortableBy({ type, isList }: Column): (text: string) => string | number | bigint {
  if (isList) return askDatabase;
  switch (type) {
    case 'Int':
    case 'Float': return Number;
    case 'BigInt': return BigInt;
    case 'DateTime':
    case 'Boolean': return (text) => text;
    default: return askDatabase;
  }
}

/** `{ item: { quantity: 3 } }` for a single partner, `{ items: { some: { quantity: 3 } } }` or `none` for a list. */
function related(relation: Relation, value: unknown, findPartners: FindPartners): Test | undefined {
  const about = (where: unknown) => testFor(relation.target, where, findPartners);
  const some = (test: Test = () => true): Test => (values) => findPartners(relation, values).some((partner) => test(partner));

  if (!isArgs(value)) return askDatabase();
  if (!relation.isList) {
    const test = about(value);
    return test && some(test);
  }
  return all(Object.entries(value).map(([name, where]) => {
    if (where === undefined) return undefined;
    const isThere = some(about(where));
    if (name === 'some') return isThere;
    return name === 'none' ? (values) => !isThere(values) : askDatabase();
  }));
}

/**
 * The values that the conditions name for some columns. Every row that fits has one of them. That tells whether the memory
 * has all these rows.
 */
export function acceptedValues(model: Model, where: unknown): AcceptedValues {
  const found = new Map<Column, readonly string[]>();
  const note = (column: Column, value: unknown) => {
    const accepted = isArgs(value) ? value.in ?? (value.equals === undefined ? undefined : [value.equals]) : [value];
    if (Array.isArray(accepted) && !accepted.some(isMissing) && column.type !== 'Float') found.set(column, textsOf(column, accepted));
  };
  for (const [key, value] of Object.entries(isArgs(where) ? where : {})) {
    if (value === undefined) continue;
    const field = model.fields.get(key);
    if (field?.kind === 'column') note(field, value);
    else if (model.uniques.has(key)) for (const [column, part] of uniqueValues(model, key, value)) note(column, part);
  }
  return found;
}

/** The columns whose values the conditions look at. */
export function columnsIn(model: Model, where: unknown): Column[] {
  return Object.entries(isArgs(where) ? where : {}).flatMap(([key, value]) => {
    if (value === undefined) return [];
    const field = model.fields.get(key);
    return field?.kind === 'column' ? [field] : model.uniques.get(key) ?? askDatabase();
  });
}

// ---------------------------------------------------------------------------
// Order
// ---------------------------------------------------------------------------

/** `Statement.orderBy` for rows in memory. Rows without a difference keep their order. */
export function inOrder(model: Model, rows: readonly Values[], orderBy: unknown): readonly Values[] {
  const orders = orderings(orderBy).map(([name, direction]) => {
    const column = model.fields.get(name);
    if (column?.kind !== 'column' || (direction !== 'asc' && direction !== 'desc')) return askDatabase();
    const sortable = sortableBy(column);
    const later = direction === 'asc' ? 1 : -1;
    return (left: Values, right: Values): number => {
      const [a, b] = [left[column.index], right[column.index]];
      if (a === b) return 0;
      // For PostgreSQL a missing value is greater than all others.
      if (a === null || b === null) return a === null ? later : -later;
      const [x, y] = [sortable(a), sortable(b)];
      return x > y ? later : x < y ? -later : 0;
    };
  });
  if (orders.length === 0) return rows;
  return [...rows].sort((left, right) => {
    for (const order of orders) {
      const difference = order(left, right);
      if (difference !== 0) return difference;
    }
    return 0;
  });
}
