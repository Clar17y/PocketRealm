import { Prisma, type PrismaClient } from '@prisma/client';
import { AsyncLocalStorage } from 'node:async_hooks';
import { type Answer, Pool, readSettings } from './connection';
import { notFound, toPrismaError, toRawQueryError, unsupported, UnsupportedQuery } from './errors';
import { type Executor, inTransaction, PoolExecutor, type TransactionLimits } from './executor';
import { type Model, models } from './model';
import { checkUnique, count, findMany, findOne, groupBy } from './read';
import { FIELD_ARGUMENTS, FIND_ARGUMENTS, FIND_ONE_ARGUMENTS, type Row } from './rows';
import { type Args, checkArguments } from './statement';
import { encodeRaw, rawDecoder, rawType } from './values';
import { Copies, type MemoryPlan, Outside, warnAboutLateChange, WorkingSet } from './workingSet';
import { create, createMany, createManyAndReturn, remove, removeMany, update, updateMany, upsert } from './write';

export type { MemoryPlan } from './workingSet';

/** What the game may use of Prisma's client, and what only the direct client can do. */
export type DatabaseClient = Omit<PrismaClient, '$on' | '$use' | '$extends'> & Partial<Pick<DirectClient, '$inMemory' | '$atOnce'>>;

type Action = (executor: Executor, model: Model, args: Args) => Promise<unknown>;
type MemoryAction = 'findOne' | 'findMany' | 'count' | 'groupBy' | 'create' | 'createMany' | 'createManyAndReturn'
  | 'update' | 'updateMany' | 'upsert' | 'remove' | 'removeMany';

/** What each call does, the arguments that it knows, and what it does if the rows are in memory. */
const actions: Record<string, [action: Action, known: readonly string[], inMemory?: MemoryAction]> = {
  findUnique: [findOne, ['where', ...FIELD_ARGUMENTS], 'findOne'],
  findUniqueOrThrow: [findOne, ['where', ...FIELD_ARGUMENTS], 'findOne'],
  findFirst: [findOne, FIND_ONE_ARGUMENTS, 'findOne'],
  findFirstOrThrow: [findOne, FIND_ONE_ARGUMENTS, 'findOne'],
  findMany: [findMany, FIND_ARGUMENTS, 'findMany'],
  count: [count, ['where', 'orderBy'], 'count'],
  groupBy: [groupBy, ['by', 'where', 'orderBy', '_count', '_sum', '_min', '_max'], 'groupBy'],
  create: [create, ['data', ...FIELD_ARGUMENTS], 'create'],
  createMany: [createMany, ['data', 'skipDuplicates'], 'createMany'],
  createManyAndReturn: [createManyAndReturn, ['data', 'skipDuplicates', ...FIELD_ARGUMENTS], 'createManyAndReturn'],
  update: [update, ['where', 'data', ...FIELD_ARGUMENTS], 'update'],
  updateMany: [updateMany, ['where', 'data'], 'updateMany'],
  upsert: [upsert, ['where', 'create', 'update', ...FIELD_ARGUMENTS], 'upsert'],
  delete: [remove, ['where', ...FIELD_ARGUMENTS], 'remove'],
  deleteMany: [removeMany, ['where'], 'removeMany'],
  // The game doesn't use these two.
  aggregate: [() => unsupported('aggregate'), []],
  updateManyAndReturn: [() => unsupported('updateManyAndReturn'), []],
};

/** The calls for one row. */
const BY_KEY = ['findUnique', 'findUniqueOrThrow', 'update', 'upsert', 'delete'];

/** Like a promise of Prisma, it starts only when somebody waits for it. That is how `$transaction([...])` can take it over. */
class Query<T> implements Prisma.PrismaPromise<T> {
  readonly [Symbol.toStringTag] = 'PrismaPromise';
  private result: Promise<T> | undefined;

  constructor(private readonly executor: Executor, readonly run: (executor: Executor) => Promise<T>) {}

  then<A = T, B = never>(onDone?: ((value: T) => A | PromiseLike<A>) | null, onError?: ((reason: unknown) => B | PromiseLike<B>) | null): Promise<A | B> {
    return this.start().then(onDone, onError);
  }

  catch<B = never>(onError?: ((reason: unknown) => B | PromiseLike<B>) | null): Promise<T | B> {
    return this.start().catch(onError);
  }

  finally(onEnd?: (() => void) | null): Promise<T> {
    return this.start().finally(onEnd);
  }

  private start(): Promise<T> {
    this.result ??= this.run(this.executor);
    return this.result;
  }
}

/** The calls for one table, for example `prisma.player`. */
class Delegate {
  constructor(readonly session: Session, readonly model: Model) {}
}

for (const [name, [action, known, inMemory]] of Object.entries(actions)) {
  Object.defineProperty(Delegate.prototype, name, {
    value(this: Delegate, args: Args = {}) {
      const { session: { executor, prisma }, model } = this;
      return new Query(executor, async (chosen) => {
        try {
          checkArguments(args, known, `${model.name}.${name}`);
          if (BY_KEY.includes(name)) checkUnique(model, args.where);
          const fromDatabase = () => action(chosen, model, args);
          const answer = inMemory && chosen instanceof WorkingSet
            ? await chosen.answer((memory) => memory[inMemory](model, args), fromDatabase)
            : await fromDatabase();
          if (answer === null && name.endsWith('OrThrow')) throw notFound(model.name, 'a query');
          return answer;
        } catch (error) {
          // Prisma has connections of its own, so it can't step in for a part of a transaction or of a work in memory.
          if (!(error instanceof UnsupportedQuery) || !prisma || !(chosen instanceof PoolExecutor)) throw toPrismaError(error, model.name);
          console.warn(`${error.message} Prisma answers ${model.name}.${name} instead.`);
          return askPrisma(prisma, model, name, args);
        }
      });
    },
  });
}

async function askPrisma(prisma: PrismaClient, model: Model, action: string, args: Args): Promise<unknown> {
  const delegates = prisma as unknown as Record<string, Record<string, (args: Args) => Promise<unknown>>>;
  return delegates[model.accessor][action](args);
}

type RawArguments = [query: TemplateStringsArray | Prisma.Sql, ...values: unknown[]];

/** Like Prisma, tells PostgreSQL the type of every value in a template. */
function rawStatement([query, ...values]: RawArguments): [text: string, values: unknown[]] {
  const sql = 'raw' in query ? Prisma.sql(query, ...values) : query;
  const text = sql.strings.reduce((before, after, i) => {
    const type = rawType(sql.values[i - 1]);
    return `${before}$${i}${type ? `::${type}` : ''}${after}`;
  });
  return [text, sql.values];
}

async function runRaw(executor: Executor, query: RawArguments): Promise<Answer> {
  const [text, values] = rawStatement(query);
  try {
    return await executor.write(text, values.map(encodeRaw));
  } catch (error) {
    throw toRawQueryError(error);
  }
}

/** The client inside of a transaction, and the part that both clients have in common. */
class Session {
  /** Only outside of a transaction there is a Prisma client that answers what this one doesn't know. */
  constructor(private readonly ownExecutor: Executor, readonly prisma?: PrismaClient) {}

  /** Where the next call goes. */
  get executor(): Executor {
    return this.ownExecutor;
  }

  $queryRaw(...query: RawArguments): Query<Row[]> {
    return new Query(this.executor, async (executor) => {
      const { rows, fields } = await runRaw(executor, query);
      const columns = fields.map(({ name, dataTypeID }) => ({ name, decode: rawDecoder(dataTypeID) }));
      return rows.map((values) => Object.fromEntries(columns.map(({ name, decode }, i) => {
        const text = values[i];
        return [name, text === null ? null : decode(text)];
      })));
    });
  }

  $executeRaw(...query: RawArguments): Query<number> {
    return new Query(this.executor, async (executor) => (await runRaw(executor, query)).rowCount ?? 0);
  }

  // PostgreSQL would have to guess the types of the values. The game doesn't use these two.
  $queryRawUnsafe(): never {
    return unsupported('$queryRawUnsafe');
  }

  $executeRawUnsafe(): never {
    return unsupported('$executeRawUnsafe');
  }
}

for (const [accessor, model] of models) {
  Object.defineProperty(Session.prototype, accessor, {
    get(this: Session) {
      const delegate = new Delegate(this, model);
      Object.defineProperty(this, accessor, { value: delegate });
      return delegate;
    },
  });
}

type Work = readonly Query<unknown>[] | ((transaction: Session) => Promise<unknown>);

class DirectClient extends Session {
  /** Where the calls of the current work go instead of the pool. */
  private readonly current = new AsyncLocalStorage<WorkingSet | Outside>();
  private readonly copies: Copies;

  constructor(private readonly pool: Pool, prisma: PrismaClient) {
    super(new PoolExecutor(pool), prisma);
    this.copies = new Copies(pool);
  }

  override get executor(): Executor {
    return this.current.getStore() ?? super.executor;
  }

  async $connect(): Promise<void> {
    await this.executor.read('SELECT 1', []);
  }

  async $disconnect(): Promise<void> {
    await Promise.all([this.pool.close(), this.prisma?.$disconnect()]);
  }

  async $transaction(work: Work, { isolationLevel, maxWait = 2000, timeout = 5000 }: TransactionLimits = {}): Promise<unknown> {
    const run = async (executor: Executor): Promise<unknown> => {
      if (typeof work === 'function') return work(new Session(executor));
      const results: unknown[] = [];
      for (const query of work) results.push(await query.run(executor));
      return results;
    };
    const current = this.current.getStore();
    if (current instanceof WorkingSet) {
      if (current.isOpen) {
        if (isolationLevel) unsupported('an isolation level for a part of a work in memory, except in $atOnce');
        try {
          return await run(current);
        } catch (error) {
          current.fail(error);
          throw error;
        }
      }
      warnAboutLateChange('a transaction');
    }
    return inTransaction(
      this.pool,
      (executor) => run(current instanceof Outside ? new Outside(executor, current.set) : executor),
      typeof work === 'function' ? { isolationLevel, maxWait, timeout } : { isolationLevel },
    );
  }

  /**
   * Loads the rows of the plan at once, lets the work read and change them in memory, and saves its changes at once: either
   * all of them or none. All calls that the work makes belong to it, also those of the functions that it calls. It has to
   * wait for all of them.
   */
  async $inMemory<T>(plan: MemoryPlan, work: () => Promise<T>): Promise<T> {
    if (this.current.getStore()) return work();
    const set = new WorkingSet(this.pool, this.copies);
    try {
      const result = await this.current.run(set, async () => {
        await set.load(plan);
        return work();
      });
      await set.save();
      return result;
    } catch (error) {
      await set.discard();
      throw toPrismaError(error);
    }
  }

  /**
   * For a part of a work in memory that happens at once, whatever becomes of the rest. It must not touch a row that the rest
   * changes.
   */
  async $atOnce<T>(work: () => Promise<T>): Promise<T> {
    const current = this.current.getStore();
    if (!(current instanceof WorkingSet)) return work();
    return this.current.run(new Outside(super.executor, current), work);
  }
}

/**
 * A client with the same calls as Prisma's that talks to PostgreSQL without Prisma's engine. The Prisma schema stays the
 * source of all tables and types. Calls in a form that it doesn't know go to the given Prisma client. If it doesn't support
 * the connection string, all calls do.
 */
export function createDirectClient(connectionString: string, prisma: PrismaClient): DatabaseClient {
  try {
    return new DirectClient(new Pool(readSettings(connectionString)), prisma) as unknown as DatabaseClient;
  } catch (error) {
    console.warn(`${(error as Error).message} Prisma answers all calls instead, which takes much more processor time.`);
    return prisma;
  }
}
