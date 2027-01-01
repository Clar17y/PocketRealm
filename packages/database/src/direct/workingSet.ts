import type { Prisma, PrismaClient } from '@prisma/client';
import { acceptedValues, type Values } from './conditions';
import type { Answer, Connection, Pool } from './connection';
import { isConflict, isPreparedOtherwise, unsupported, UnsupportedQuery, writeConflict } from './errors';
import { type Executor, openTransaction, PoolExecutor, type TransactionExecutor, type TransactionLimits } from './executor';
import { Memory, Table } from './memory';
import { type Column, type Model, models, reachedByDeletion, type Relation } from './model';
import { checkRows, type Step, stepsToSave } from './save';
import { isArgs, Statement } from './statement';
import type { SqlText } from './values';

type Accessor = Uncapitalize<Prisma.ModelName>;

/** Conditions for the rows of some tables. */
type Rows = { readonly [Name in Accessor]?: Prisma.Args<PrismaClient[Name], 'findMany'>['where'] };

/** What a piece of work needs from the database. It can ask for anything else as well, but has to wait for the answer. */
export interface MemoryPlan {
  /**
   * The row to which the own rows belong, by its id. The work locks it before it saves anything. If everybody else locks it
   * first too, two of them can't wait for each other.
   */
  readonly owner?: readonly [table: Accessor, id: string];
  /** Rows that hardly anybody else changes at the same time. If it happens, the work fails with P2034 and changes nothing. */
  readonly own: Rows;
  /** Rows that others change all the time, for example those of a guild. In memory the work can only add to their numbers. */
  readonly shared?: Rows;
  /**
   * Relations from an own table to another one that never lead to somebody else's rows. For example, only the owner of an
   * item can wear it, so the `playerEquipment` of every `item` in memory is there too.
   */
  readonly closed?: { readonly [Name in Accessor]?: string };
  /**
   * Own rows that decide together about new ones. For example, a backpack has only so many slots. If somebody else has added
   * one of them or taken one away in the meantime, the work fails with P2034, too.
   */
  readonly guarded?: Rows;
  /** Tables that hardly ever change. The process keeps copies of them as long as the version stays the same. */
  readonly copies?: { readonly version: () => Promise<number>; readonly tables: readonly Accessor[] };
  /** Everything else that the work will ask. The answers come together with the rows, and the work finds them there. */
  readonly questions?: readonly (() => Promise<unknown>)[];
}

async function loadTable(connection: Connection, model: Model, where?: unknown): Promise<Values[]> {
  const statement = new Statement();
  const alias = statement.alias();
  for (const column of model.columns) statement.column(alias, column);
  const sql = `SELECT ${statement.columns.join(',')} FROM ${model.table} ${alias}${statement.where(model, where, alias)}`;
  return (await connection.query(sql, statement.values)).rows;
}

/**
 * All that `load` sends at once finds the rows as they were at the same moment. Otherwise somebody could change several rows
 * in between, and the work would see only a part of that.
 */
function atOneMoment(connection: Connection, load: () => readonly Promise<void>[]): Promise<void>[] {
  return [connection.command('BEGIN ISOLATION LEVEL REPEATABLE READ'), ...load(), connection.command('COMMIT')];
}

/** Whole tables that all work in this process shares. */
export class Copies {
  private version: number | undefined;
  private tables = new Map<Model, Promise<Table>>();

  constructor(private readonly pool: Pool) {}

  async get({ version: ask, tables: names }: NonNullable<MemoryPlan['copies']>): Promise<Table[]> {
    // The copies are read after the version, so they are never older than it.
    const version = await ask();
    if (version !== this.version) {
      this.version = version;
      this.tables = new Map();
    }
    const { tables } = this;
    return Promise.all(names.map((name) => {
      const model = models.get(name)!;
      const copy = tables.get(model) ?? loadTable(this.pool.reader(), model).then((rows) => new Table(model, rows, new Map(), undefined, 'copy'));
      tables.set(model, copy);
      // The next one who needs it tries again.
      copy.catch(() => tables.delete(model));
      return copy;
    }));
  }
}

/** The values that make up the conditions, or nothing if there are other conditions. */
function plainValues(model: Model, where: unknown): ReadonlyMap<Column, string> | undefined {
  if (!isArgs(where) || Object.values(where).some(isArgs)) return undefined;
  const accepted = [...acceptedValues(model, where)];
  return accepted.length === Object.keys(where).length ? new Map(accepted.map(([column, [text]]) => [column, text])) : undefined;
}

const modelsByTable = new Map([...models.values()].map((model) => [model.table.split('"')[3].toLowerCase(), model]));

/** The tables that a statement names. Without quotes, SQL doesn't care about capitals. */
function modelsIn(text: string): Model[] {
  return [...new Set(text.toLowerCase().match(/\w+/g))].flatMap((word) => modelsByTable.get(word) ?? []);
}

/** Whether a statement only asks something, as opposed to a change or a lock. */
function isQuestion(text: string): boolean {
  return /^\s*SELECT\b/i.test(text) && !/\bFOR\s+(NO|KEY|UPDATE|SHARE)\b|\bINTO\b|\bpg_|\b(nextval|setval|set_config)\b/i.test(text);
}

/** Others may wait for the rows of a transaction, so it has to be over after this time. */
const MOST_OPEN_MS = 5000;

/** Somebody has not waited for a change. It is saved nevertheless, even if the work has failed. */
export function warnAboutLateChange(change: string): void {
  console.warn(`A change came after the end of the work that it belongs to: ${change}`);
}

/**
 * The rows for a piece of work. They are loaded at once, answer its calls and take its changes. At the end all changes are
 * saved at once. Calls that the memory can't answer go to the database, and the working set is the executor for them. As
 * soon as one of them could notice the changes, it gets a transaction in which they have already happened.
 */
export class WorkingSet implements Executor {
  /** Later calls belong to nobody any more and go to the database as usual. */
  isOpen = true;
  private memory = new Memory();
  private readonly outside: Executor;
  private readonly answers = new Map<string, { readonly about: readonly Model[]; readonly answer: Promise<Answer> }>();
  private transaction: Promise<TransactionExecutor> | undefined;
  /** What the transaction begins with. */
  private readonly first: Step[] = [];
  /** The changes that are on their way to the database. */
  private readonly sent: Promise<unknown>[] = [];
  private failure: { readonly reason: unknown } | undefined;

  constructor(private readonly pool: Pool, private readonly copies: Copies) {
    this.outside = new PoolExecutor(pool);
  }

  async load({ owner, own, shared = {}, closed = {}, guarded = {}, copies, questions = [] }: MemoryPlan): Promise<void> {
    const reader = this.pool.reader();
    const load = (rows: Rows, use: 'own' | 'shared') => Object.entries(rows).map(async ([name, where]) => {
      const model = models.get(name)!;
      const relation = model.fields.get(closed[name as Accessor] ?? '') as Relation | undefined;
      this.memory.add(new Table(model, await loadTable(reader, model, where), plainValues(model, where), relation, use));
    });
    await Promise.all([
      ...atOneMoment(reader, () => [...load(own, 'own'), ...load(shared, 'shared')]),
      copies && this.copies.get(copies).then((tables) => tables.forEach((table) => this.memory.add(table))),
      ...questions.map((ask) => ask()),
    ]).catch((error: unknown) => {
      // The rows of a second attempt would be newer than the copies and the answers, so everything has to start again.
      throw isPreparedOtherwise(error) ? writeConflict() : error;
    });
    // The transaction would have begun without the checks that follow here.
    if (this.transaction) unsupported('changes in the questions of a plan');
    if (owner) this.first.push({ text: `SELECT 1 FROM ${models.get(owner[0])!.table} WHERE id=$1 FOR NO KEY UPDATE`, values: [owner[1]] });
    for (const [name, where] of Object.entries(guarded)) {
      const model = models.get(name)!;
      this.first.push(checkRows(model, where, this.memory.findMany(model, { where, select: { id: true } }).map(({ id }) => id as string)));
    }
  }

  /** Answers a call from memory if that is possible. A call that fails changes nothing. */
  async answer(fromMemory: (memory: Memory) => unknown, fromDatabase: () => Promise<unknown>): Promise<unknown> {
    const { memory, isOpen } = this;
    if (!isOpen) return fromDatabase();
    const { age } = memory;
    try {
      return fromMemory(memory);
    } catch (error) {
      memory.undo(age);
      if (!(error instanceof UnsupportedQuery)) throw error;
    }
    return fromDatabase();
  }

  /** From here on nothing can be saved any more, because a part of the changes should not have happened. */
  private fail(reason: unknown): void {
    this.failure ??= { reason };
  }

  async save(): Promise<void> {
    if (!this.failure && (this.transaction || this.memory.age > 0)) {
      await this.afterChanges((inside) => {
        this.close();
        return inside.commit();
      });
      // PostgreSQL doesn't call it an error if it has to undo everything instead. The changes know better.
      await Promise.all(this.sent);
    }
    this.close();
    if (this.failure) throw this.failure.reason;
  }

  async discard(): Promise<void> {
    this.close();
    const inside = await this.transaction?.catch(() => undefined);
    await inside?.rollback();
  }

  /** A timer that the work has set can keep this set for a long time, but doesn't need the rows. */
  private close(): void {
    this.isOpen = false;
    this.memory = new Memory();
    this.answers.clear();
  }

  // -------------------------------------------------------------------------
  // What the memory can't answer
  // -------------------------------------------------------------------------

  async read(text: string, values: SqlText[]): Promise<Answer> {
    return this.isOpen ? this.ask(text, values, 'read') : this.outside.read(text, values);
  }

  async write(text: string, values: SqlText[]): Promise<Answer> {
    if (!this.isOpen) {
      if (!isQuestion(text)) warnAboutLateChange(text);
      return this.outside.write(text, values);
    }
    if (isQuestion(text)) return this.ask(text, values, 'write');
    return this.afterChanges((inside) => {
      this.forgetChanged(text);
      return this.send(inside, text, values);
    });
  }

  /** Nobody can take back only the changes of this part. If it fails, nothing is saved, even if the rest doesn't care. */
  async atomic<T>(work: (inside: Executor) => Promise<T>, limits?: TransactionLimits): Promise<T> {
    if (!this.isOpen) {
      warnAboutLateChange('a transaction');
      return this.outside.atomic(work, limits);
    }
    if (limits?.isolationLevel) unsupported('an isolation level for a part of a work in memory, except in $atOnce');
    try {
      return await work(this);
    } catch (error) {
      this.fail(error);
      throw error;
    }
  }

  /** The memory doesn't know what this statement has done. */
  forgetChanged(text: string): void {
    if (isQuestion(text)) return;
    const named = modelsIn(text);
    const changed = /\bDELETE\b/i.test(text) ? reachedByDeletion(named) : new Set(named);
    this.memory.forget(changed);
    this.forgetAnswers(changed);
  }

  private forgetAnswers(changed: ReadonlySet<Model>): void {
    for (const [question, { about }] of this.answers) {
      if (about.some((model) => changed.has(model))) this.answers.delete(question);
    }
  }

  /**
   * The same question gets the same answer until the work changes something about it. But raw SQL, which comes as a `write`,
   * can also ask for the time.
   */
  private async ask(text: string, values: SqlText[], how: 'read' | 'write'): Promise<Answer> {
    const about = modelsIn(text);
    const { touched } = this.memory;
    if (about.some((model) => touched.has(model))) await this.afterChanges(async () => undefined);
    const { transaction, outside } = this;
    const answer = () => (transaction ? transaction.then((inside) => this.send(inside, text, values)) : outside[how](text, values));
    if (how === 'write') return answer();
    const question = JSON.stringify([text, values]);
    const known = this.answers.get(question) ?? { about, answer: answer() };
    this.answers.set(question, known);
    return known.answer;
  }

  /** Goes on in a transaction in which all changes have happened. Nothing can come in between. */
  private async afterChanges<T>(goOn: (inside: TransactionExecutor) => Promise<T>): Promise<T> {
    this.transaction ??= this.begin();
    const inside = await this.transaction;
    const { changed, touched } = this.memory;
    this.sendAhead(inside, stepsToSave([...changed]));
    this.forgetAnswers(touched);
    this.memory.settle();
    return goOn(inside);
  }

  private async begin(): Promise<TransactionExecutor> {
    const inside = await openTransaction(this.pool, { timeout: MOST_OPEN_MS });
    this.sendAhead(inside, this.first);
    return inside;
  }

  /** The next statement doesn't have to wait for the answers to these. */
  private sendAhead(inside: TransactionExecutor, steps: readonly Step[]): void {
    this.sent.push(...steps.map(({ text, values }) => this.send(inside, text, values, true).catch(() => undefined)));
  }

  /** After a failure PostgreSQL refuses all other statements of the transaction, so the first one gives the reason. */
  private async send(inside: TransactionExecutor, text: string, values: SqlText[], isSave = false): Promise<Answer> {
    try {
      return await inside.write(text, values);
    } catch (error) {
      this.fail(isConflict(error, isSave) ? writeConflict(modelsIn(text)[0]?.name) : error);
      throw this.failure!.reason;
    }
  }
}

/** For a part of the work that happens at once, whatever becomes of the rest. */
export class Outside implements Executor {
  constructor(private readonly executor: Executor, private readonly set: WorkingSet) {}

  get isOpen(): boolean {
    return this.set.isOpen;
  }

  async read(text: string, values: SqlText[]): Promise<Answer> {
    return this.executor.read(text, values);
  }

  async write(text: string, values: SqlText[]): Promise<Answer> {
    try {
      return await this.executor.write(text, values);
    } finally {
      this.set.forgetChanged(text);
    }
  }

  async atomic<T>(work: (inside: Executor) => Promise<T>, limits?: TransactionLimits): Promise<T> {
    return this.executor.atomic((inside) => work(new Outside(inside, this.set)), limits);
  }
}
