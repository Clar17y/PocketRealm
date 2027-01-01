import type { Values } from './conditions';
import { calculated, type KeptRow, type Table } from './memory';
import { type Column, type Model, models } from './model';
import { groupedBy, Statement } from './statement';
import { arrayLiteral, type SqlText } from './values';
import { insertMany, insertOne, tableOf, valueInTable } from './write';

export interface Step {
  readonly text: string;
  readonly values: SqlText[];
}

/** Every table comes after those that its rows refer to. */
const places = new Map<Model, number>();
function findPlace(model: Model, waiting: readonly Model[] = []): void {
  if (places.has(model) || waiting.includes(model)) return;
  for (const field of model.fields.values()) {
    if (field.kind === 'relation' && field.isOwner) findPlace(field.target, [...waiting, model]);
  }
  places.set(model, places.size);
}
for (const model of models.values()) findPlace(model);

/**
 * The statements that bring the changes of these tables into the database. They can follow each other without waiting for
 * answers. If somebody else has changed a row since it was read, its statement fails, and with it the whole transaction.
 */
export function stepsToSave(tables: readonly Table[]): Step[] {
  const sorted = [...tables].sort((left, right) => places.get(left.model)! - places.get(right.model)!);
  return [
    ...sorted.flatMap(removals).reverse(),
    ...sorted.flatMap(insertions),
    // Everybody else also changes a guild before its members. In another order two could wait for each other.
    ...sorted.flatMap(updates),
  ];
}

/** A statement that fails if the database has another number of these rows. */
export function checkNumber(model: Model, where: unknown, number: number): Step {
  const statement = new Statement();
  const alias = statement.alias();
  const conditions = statement.where(model, where, alias);
  return { text: `SELECT ${failUnless(statement, number)} FROM ${model.table} ${alias}${conditions}`, values: statement.values };
}

/** A division by zero if there is another number of rows. */
function failUnless(statement: Statement, number: number): string {
  return `1/(COUNT(*)=${statement.parameter(String(number))})::int`;
}

/** The values of one row become parameters. Those of several rows become lists, which PostgreSQL turns into the table `v`. */
class Rows {
  readonly statement = new Statement();
  private readonly lists: string[] = [];

  constructor(private readonly saved: readonly Values[]) {}

  /** The value for the current row. */
  value(column: Column, texts: readonly SqlText[]): string {
    if (texts.length === 1) return this.statement.parameter(texts[0]);
    return valueInTable(column, this.lists.push(this.statement.parameter(arrayLiteral(texts))) - 1);
  }

  /** The condition that the row still has the same values in these columns. */
  unchanged(columns: Iterable<Column>): string {
    return [...columns].map((column) => {
      const before = this.value(column, this.saved.map((values) => values[column.index]));
      return `t0.${column.sql} ${column.isRequired ? '=' : 'IS NOT DISTINCT FROM'} ${before}`;
    }).join(' AND ');
  }

  /** ` FROM unnest(...)`, or nothing for one row. */
  table(keyword: 'FROM' | 'USING'): string {
    return this.lists.length > 0 ? ` ${keyword} ${tableOf(this.lists)}` : '';
  }

  /** The statement with this change. It fails if it doesn't find every row. */
  finish(change: string): Step {
    const { statement, saved } = this;
    return { text: `WITH done AS (${change} RETURNING 1) SELECT ${failUnless(statement, saved.length)} FROM done`, values: statement.values };
  }
}

function removals({ model, rows }: Table): Step[] {
  const removed = rows.filter(({ saved, values }) => saved && !values).map(({ saved }) => saved!);
  if (removed.length === 0) return [];
  const list = new Rows(removed);
  const conditions = list.unchanged(model.columns);
  return [list.finish(`DELETE FROM ${model.table} t0${list.table('USING')} WHERE ${conditions}`)];
}

function insertions({ model, rows }: Table): Step[] {
  const created = rows.filter(({ saved, values }) => !saved && values)
    .map(({ values }) => new Map(model.columns.map((column) => [column, values![column.index]])));
  if (created.length === 0) return [];
  const statement = new Statement();
  const text = created.length === 1 ? insertOne(statement, model, created[0], 't0') : insertMany(statement, model, created, 't0');
  return [{ text, values: statement.values }];
}

/** One statement for all rows in which the same columns have changed for the same reasons. */
function updates({ model, rows, use, complete }: Table): Step[] {
  const isReplaced = ({ index }: Column, { saved, values }: KeptRow) => saved![index] !== values![index];
  const isReason = (column: Column, { reasons }: KeptRow) => !model.key.includes(column) && reasons?.has(column) === true;
  // A change that leaves everything as it was still depends on its conditions.
  const changed = rows.filter((row) => row.saved && row.values && row.saved !== row.values
    && model.columns.some((column) => isReplaced(column, row) || isReason(column, row)));
  const groups = groupedBy(changed, (row) => model.columns.map((column) => [isReplaced(column, row), isReason(column, row)]).join());
  return [...groups.values()].map((group) => {
    const [first] = group;
    const list = new Rows(group.map(({ saved }) => saved!));
    const values = model.columns.filter((column) => isReplaced(column, first)).map((column) => {
      if (use === 'own') return `${column.sql}=${list.value(column, group.map((row) => row.values![column.index]))}`;
      return `${column.sql}=t0.${column.sql}+${list.value(column, group.map((row) => difference(column, row)))}`;
    });
    if (values.length === 0) values.push(`${model.key[0].sql}=t0.${model.key[0].sql}`);
    // Every change of a row changes its update time, whatever it was about.
    const isChecked = (column: Column) => isReason(column, first) || (isReplaced(column, first) && !column.isUpdatedAt);
    // The row must also still be one of those that were loaded: the item can have another owner now.
    const checked = use === 'own' ? model.columns.filter((column) => isChecked(column) || complete?.has(column)) : [];
    const conditions = list.unchanged(new Set([...model.key, ...checked]));
    return list.finish(`UPDATE ${model.table} t0 SET ${values.join(',')}${list.table('FROM')} WHERE ${conditions}`);
  });
}

function difference(column: Column, { saved, values }: KeptRow): SqlText {
  return calculated(column, values![column.index], 'decrement', saved![column.index]!);
}
