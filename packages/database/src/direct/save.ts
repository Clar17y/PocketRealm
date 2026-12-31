import type { Values } from './conditions';
import type { KeptRow, Table } from './memory';
import { type Column, type Model, models } from './model';
import { groupedBy, Statement } from './statement';
import { arrayLiteral, type SqlText } from './values';
import { insertMany, insertOne, tableOf, valueInTable } from './write';

interface Step {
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
export function takeChanges(tables: readonly Table[]): Step[] {
  const sorted = [...tables].sort((left, right) => places.get(left.model)! - places.get(right.model)!);
  const steps = [
    ...sorted.flatMap(removals).reverse(),
    ...sorted.flatMap(insertions),
    ...sorted.filter(({ use }) => use === 'own').flatMap(updates),
    // Others wait for these rows until the transaction ends, so they come last.
    ...sorted.filter(({ use }) => use === 'shared').flatMap(updates),
  ];
  for (const { rows } of sorted) {
    for (const row of rows) {
      row.saved = row.values;
      row.reasons.clear();
    }
  }
  return steps;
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

  /** The division by zero makes the statement fail if it hasn't found every row. */
  finish(change: string): Step {
    const { statement, saved } = this;
    const count = statement.parameter(String(saved.length));
    return { text: `WITH done AS (${change} RETURNING 1) SELECT 1/(COUNT(*)=${count})::int FROM done`, values: statement.values };
  }
}

function removals({ model, rows }: Table): Step[] {
  const removed = rows.filter(({ saved, values }) => saved && !values).map(({ saved }) => saved!);
  if (removed.length === 0) return [];
  const list = new Rows(removed);
  const conditions = list.unchanged(model.columns.filter(({ isUpdatedAt }) => !isUpdatedAt));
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
function updates({ model, rows, use }: Table): Step[] {
  const isReplaced = ({ index }: Column, { saved, values }: KeptRow) => saved![index] !== values![index];
  const changed = rows.filter((row) => row.saved && row.values && model.columns.some((column) => isReplaced(column, row)));
  const groups = groupedBy(changed, (row) =>
    model.columns.map((column) => (isReplaced(column, row) ? 'changed' : row.reasons.has(column) && 'reason')).join());
  return [...groups.values()].map((group) => {
    const [{ reasons }] = group;
    const replaced = model.columns.filter((column) => isReplaced(column, group[0]));
    const list = new Rows(group.map(({ saved }) => saved!));
    const values = replaced.map((column) => {
      if (use === 'own') return `${column.sql}=${list.value(column, group.map((row) => row.values![column.index]))}`;
      return `${column.sql}=t0.${column.sql}+${list.value(column, group.map((row) => difference(column, row)))}`;
    }).join(',');
    // Every change of a row changes its update time, whatever it was about.
    const checked = use === 'own' ? model.columns.filter((column) => !column.isUpdatedAt && (replaced.includes(column) || reasons.has(column))) : [];
    const conditions = list.unchanged(new Set([...model.key, ...checked]));
    return list.finish(`UPDATE ${model.table} t0 SET ${values}${list.table('FROM')} WHERE ${conditions}`);
  });
}

function difference({ index, type }: Column, { saved, values }: KeptRow): string {
  const [before, after] = [saved![index]!, values![index]!];
  return String(type === 'BigInt' ? BigInt(after) - BigInt(before) : Number(after) - Number(before));
}
