import { Prisma } from '@prisma/client';
import type { DatabaseClient } from '../client';

const given = process.env.DATABASE_URL ?? 'postgresql://nowhere';

/** The tests that need a database are skipped if DATABASE_URL doesn't lead to one on this machine. */
export const isLocal = ['localhost', '127.0.0.1'].includes(new URL(given).hostname);
/** The clients are created even if the tests are skipped. They don't connect then, but would warn about some addresses. */
export const url = isLocal ? given : 'postgresql://localhost';

export type Database = Prisma.TransactionClient;

/** Does the work in a transaction that leaves nothing behind. */
export async function rolledBack<T>(client: DatabaseClient, work: (db: Database) => Promise<T>, timeout = 5000): Promise<T> {
  const undo = new Error('Undo everything');
  let result: T;
  try {
    await client.$transaction(async (db) => {
      result = await work(db);
      throw undo;
    }, { timeout });
  } catch (error) {
    if (error !== undo) throw error;
  }
  return result!;
}

const MADE_UP_ID = /^([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|c[0-9a-z]{24})$/;

/** Shows the types and the order of fields as well. Ids and times that were made up in this run all look the same. */
export function show(value: unknown): unknown {
  if (value instanceof Date) return Math.abs(value.getTime() - Date.now()) < 60_000 ? 'Date: now' : `Date: ${value.toISOString()}`;
  if (Prisma.Decimal.isDecimal(value)) return `Decimal: ${value.toString()}`;
  if (typeof value === 'bigint') return `BigInt: ${value}`;
  if (typeof value === 'string') return MADE_UP_ID.test(value) ? 'made-up id' : value;
  if (Array.isArray(value)) return value.map(show);
  if (typeof value === 'object' && value !== null) return Object.entries(value).map(([name, item]) => [name, show(item)]);
  return value;
}

export function showError(error: unknown): unknown {
  const { constructor, code, meta } = error as Prisma.PrismaClientKnownRequestError;
  return { error: constructor.name, code, meta };
}
