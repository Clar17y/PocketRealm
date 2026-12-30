import { PrismaClient } from '@prisma/client';
import { createDirectClient, type DatabaseClient } from './direct/client';

declare global {
  // eslint-disable-next-line no-var
  var prisma: DatabaseClient | undefined;
}

/** DATABASE_CLIENT chooses who talks to the database: `prisma` (the default) or the lighter `direct`. */
function createClient(): DatabaseClient {
  const choice = process.env.DATABASE_CLIENT ?? 'prisma';
  const client = new PrismaClient();
  if (choice === 'prisma') return client;
  if (choice === 'direct') return createDirectClient(process.env.DATABASE_URL, client);
  throw new Error(`DATABASE_CLIENT is "${choice}", but it can only be "prisma" or "direct".`);
}

export const prisma = global.prisma || createClient();

if (process.env.NODE_ENV !== 'production') {
  global.prisma = prisma;
}

export * from '@prisma/client';
