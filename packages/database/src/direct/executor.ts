import type { Prisma } from '@prisma/client';
import type { Answer, Connection, Pool } from './connection';
import { invalid, isPreparedOtherwise, knownError, toPrismaError } from './errors';
import type { SqlText } from './values';

/** Where the statements of a call go: to the pool, or to the connection of a transaction. */
export interface Executor {
  /** A statement that changes nothing and locks nothing. */
  read(text: string, values: SqlText[]): Promise<Answer>;
  /** Any other statement. */
  write(text: string, values: SqlText[]): Promise<Answer>;
  /** Several statements of which all happen or none. The limits are for the transaction that begins, if there isn't one yet. */
  atomic<T>(work: (inside: Executor) => Promise<T>, limits?: TransactionLimits): Promise<T>;
}

export class PoolExecutor implements Executor {
  constructor(private readonly pool: Pool) {}

  async read(text: string, values: SqlText[]): Promise<Answer> {
    const ask = () => this.pool.reader().query(text, values);
    return ask().catch((error: unknown) => {
      if (isPreparedOtherwise(error)) return ask();
      throw error;
    });
  }

  async write(text: string, values: SqlText[]): Promise<Answer> {
    const connection = await this.pool.borrow();
    try {
      return await connection.query(text, values);
    } finally {
      this.pool.release(connection);
    }
  }

  async atomic<T>(work: (inside: Executor) => Promise<T>, limits?: TransactionLimits): Promise<T> {
    const inside = await openTransaction(this.pool, limits);
    try {
      const result = await work(inside);
      await inside.commit();
      return result;
    } catch (error) {
      await inside.rollback();
      throw error;
    }
  }
}

type Ending = 'a committed transaction' | 'a transaction that was rolled back' | 'an expired transaction';

export class TransactionExecutor implements Executor {
  private ending: Ending | undefined;
  private readonly expiry: NodeJS.Timeout | undefined;

  constructor(private readonly pool: Pool, private readonly connection: Connection, timeout?: number) {
    if (timeout !== undefined) this.expiry = setTimeout(() => void this.rollback('an expired transaction'), timeout);
  }

  async read(text: string, values: SqlText[]): Promise<Answer> {
    return this.write(text, values);
  }

  async write(text: string, values: SqlText[]): Promise<Answer> {
    this.checkOpen('query');
    const answer = await this.connection.query(text, values);
    // As with Prisma, the time limit doesn't interrupt a statement, but its answer comes too late.
    if (this.ending === 'an expired transaction') this.checkOpen('query');
    return answer;
  }

  async atomic<T>(work: (inside: Executor) => Promise<T>): Promise<T> {
    return work(this);
  }

  async commit(): Promise<void> {
    this.checkOpen('commit');
    await this.end('COMMIT', 'a committed transaction');
  }

  /** Does nothing if the transaction is over. If it fails, the connection is lost and PostgreSQL rolls back by itself. */
  async rollback(ending: Ending = 'a transaction that was rolled back'): Promise<void> {
    if (!this.ending) await this.end('ROLLBACK', ending).catch(() => undefined);
  }

  /** From here on the connection takes no more statements of this transaction, so it can go back afterwards. */
  private async end(command: 'COMMIT' | 'ROLLBACK', ending: Ending): Promise<void> {
    this.ending = ending;
    clearTimeout(this.expiry);
    try {
      await this.connection.command(command);
    } catch (error) {
      throw toPrismaError(error);
    } finally {
      this.pool.release(this.connection);
    }
  }

  private checkOpen(what: 'query' | 'commit'): void {
    if (this.ending) throw transactionError(`Transaction already closed: A ${what} cannot be executed on ${this.ending}.`);
  }
}

function transactionError(error: string): Error {
  return knownError('P2028', `Transaction API error: ${error}`, { error });
}

export interface TransactionLimits {
  isolationLevel?: Prisma.TransactionIsolationLevel;
  /** How long to wait for a connection. */
  maxWait?: number;
  /** How long the transaction may take. */
  timeout?: number;
}

const BEGIN = new Map<string | undefined, string>([
  [undefined, 'BEGIN'],
  ['ReadUncommitted', 'BEGIN ISOLATION LEVEL READ UNCOMMITTED'],
  ['ReadCommitted', 'BEGIN ISOLATION LEVEL READ COMMITTED'],
  ['RepeatableRead', 'BEGIN ISOLATION LEVEL REPEATABLE READ'],
  ['Serializable', 'BEGIN ISOLATION LEVEL SERIALIZABLE'],
]);

/**
 * Begins a transaction that the caller has to commit or roll back. Without limits it waits like any other statement and may
 * take as long as it needs.
 */
export async function openTransaction(
  pool: Pool,
  { isolationLevel, maxWait, timeout }: TransactionLimits = {},
): Promise<TransactionExecutor> {
  const begin = BEGIN.get(isolationLevel) ?? invalid(`Invalid isolation level \`${isolationLevel}\`.`);
  const connection = await pool.borrow(maxWait).catch((error: unknown) => {
    throw maxWait === undefined ? error : transactionError('Unable to start a transaction in the given time.');
  });
  // Nobody waits for the answer: BEGIN travels together with the first statement. It only fails if the connection is lost.
  connection.command(begin).catch(() => undefined);
  return new TransactionExecutor(pool, connection, timeout);
}
