import { Prisma, type PrismaClient } from '@prisma/client';
import { type Answer, Pool, readSettings } from './connection';
import { notFound, toPrismaError, toRawQueryError, unsupported, UnsupportedQuery } from './errors';
import { type Executor, inTransaction, PoolExecutor, type TransactionLimits } from './executor';
import { type Model, readModels } from './model';
import { checkUnique, count, findMany, findOne, groupBy } from './read';
import { FIELD_ARGUMENTS, FIND_ARGUMENTS, FIND_ONE_ARGUMENTS, type Row } from './rows';
import { type Args, checkArguments } from './statement';
import { encodeRaw, rawDecoder, rawType } from './values';
import { create, createMany, createManyAndReturn, remove, removeMany, update, updateMany, upsert } from './write';

/** What the game may use of Prisma's client. */
export type DatabaseClient = Omit<PrismaClient, '$on' | '$use' | '$extends'>;

type Action = (executor: Executor, model: Model, args: Args) => Promise<unknown>;

async function findUnique(executor: Executor, model: Model, args: Args): Promise<Row | null> {
  checkUnique(model, args.where);
  return findOne(executor, model, args);
}

const orThrow = (find: typeof findOne): Action => async (executor, model, args) => {
  const row = await find(executor, model, args);
  if (!row) throw notFound(model.name, 'a query');
  return row;
};

/** What each call does, and the arguments that it knows. */
const actions: Record<string, [action: Action, known: readonly string[]]> = {
  findUnique: [findUnique, ['where', ...FIELD_ARGUMENTS]],
  findUniqueOrThrow: [orThrow(findUnique), ['where', ...FIELD_ARGUMENTS]],
  findFirst: [findOne, FIND_ONE_ARGUMENTS],
  findFirstOrThrow: [orThrow(findOne), FIND_ONE_ARGUMENTS],
  findMany: [findMany, FIND_ARGUMENTS],
  count: [count, ['where', 'orderBy']],
  groupBy: [groupBy, ['by', 'where', 'orderBy', '_count', '_sum', '_min', '_max']],
  create: [create, ['data', ...FIELD_ARGUMENTS]],
  createMany: [createMany, ['data', 'skipDuplicates']],
  createManyAndReturn: [createManyAndReturn, ['data', 'skipDuplicates', ...FIELD_ARGUMENTS]],
  update: [update, ['where', 'data', ...FIELD_ARGUMENTS]],
  updateMany: [updateMany, ['where', 'data']],
  upsert: [upsert, ['where', 'create', 'update', ...FIELD_ARGUMENTS]],
  delete: [remove, ['where', ...FIELD_ARGUMENTS]],
  deleteMany: [removeMany, ['where']],
  // The game doesn't use these two.
  aggregate: [() => unsupported('aggregate'), []],
  updateManyAndReturn: [() => unsupported('updateManyAndReturn'), []],
};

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
  constructor(readonly executor: Executor, readonly model: Model, readonly prisma: PrismaClient | undefined) {}
}

for (const [name, [action, known]] of Object.entries(actions)) {
  Object.defineProperty(Delegate.prototype, name, {
    value(this: Delegate, args: Args = {}) {
      const { executor, model, prisma } = this;
      return new Query(executor, async (chosen) => {
        try {
          checkArguments(args, known, `${model.name}.${name}`);
          return await action(chosen, model, args);
        } catch (error) {
          // Prisma can't step in within a transaction, because it has connections of its own.
          if (!(error instanceof UnsupportedQuery) || !prisma || chosen !== executor) throw toPrismaError(error, model.name);
          console.warn(`${error.message} Prisma answers ${model.name}.${name} instead.`);
          return askPrisma(prisma, model, name, args);
        }
      });
    },
  });
}

const accessorOf = (model: Model) => model.name[0].toLowerCase() + model.name.slice(1);

async function askPrisma(prisma: PrismaClient, model: Model, action: string, args: Args): Promise<unknown> {
  const delegates = prisma as unknown as Record<string, Record<string, (args: Args) => Promise<unknown>>>;
  return delegates[accessorOf(model)][action](args);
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
  constructor(protected readonly executor: Executor, protected readonly prisma?: PrismaClient) {}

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

for (const model of readModels().values()) {
  Object.defineProperty(Session.prototype, accessorOf(model), {
    get(this: Session & { executor: Executor; prisma?: PrismaClient }) {
      const delegate = new Delegate(this.executor, model, this.prisma);
      Object.defineProperty(this, accessorOf(model), { value: delegate });
      return delegate;
    },
  });
}

type Work = readonly Query<unknown>[] | ((transaction: Session) => Promise<unknown>);

class DirectClient extends Session {
  constructor(private readonly pool: Pool, prisma: PrismaClient) {
    super(new PoolExecutor(pool), prisma);
  }

  async $connect(): Promise<void> {
    await this.executor.read('SELECT 1', []);
  }

  async $disconnect(): Promise<void> {
    await Promise.all([this.pool.close(), this.prisma?.$disconnect()]);
  }

  async $transaction(work: Work, { isolationLevel, maxWait = 2000, timeout = 5000 }: TransactionLimits = {}): Promise<unknown> {
    if (typeof work === 'function') {
      return inTransaction(this.pool, (executor) => work(new Session(executor)), { isolationLevel, maxWait, timeout });
    }
    return inTransaction(this.pool, async (executor) => {
      const results: unknown[] = [];
      for (const query of work) results.push(await query.run(executor));
      return results;
    }, { isolationLevel });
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
