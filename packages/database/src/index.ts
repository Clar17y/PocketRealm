import { PrismaClient } from '@prisma/client';
import { createDirectClient, type DatabaseClient } from './direct/client';

declare global {
  // eslint-disable-next-line no-var
  var prisma: DatabaseClient | undefined;
}

function createClient(): DatabaseClient {
  // Prisma comes first, because it can read DATABASE_URL from an .env file.
  const client = new PrismaClient();
  const { DATABASE_URL } = process.env;
  // Without an address the first call fails, and Prisma says what is missing.
  return DATABASE_URL ? createDirectClient(DATABASE_URL, client) : client;
}

export const prisma = global.prisma || createClient();

if (process.env.NODE_ENV !== 'production') {
  global.prisma = prisma;
}

export type { MemoryPlan } from './direct/client';
export * from '@prisma/client';
