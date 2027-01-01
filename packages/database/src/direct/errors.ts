import { Prisma } from '@prisma/client';

export const clientVersion = Prisma.prismaVersion.client;

/**
 * Thrown for a form of a call that this client doesn't know. Outside of a transaction Prisma answers it instead. In a
 * transaction the call has to be written differently, or the form has to be added here. What only the memory doesn't know,
 * the database answers.
 */
export class UnsupportedQuery extends Error {}

export function unsupported(what: string): never {
  throw new UnsupportedQuery(`The direct database client doesn't support ${what}.`);
}

export function invalid(message: string): never {
  throw new Prisma.PrismaClientValidationError(message, { clientVersion });
}

export function knownError(
  code: string,
  message: string,
  meta?: Record<string, unknown>,
): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError(message, { code, clientVersion, meta });
}

export function notFound(modelName: string, operation: 'a query' | 'an update' | 'a delete'): Error {
  const cause = `No record was found for ${operation}.`;
  return knownError(
    'P2025',
    `An operation failed because it depends on one or more records that were required but not found. ${cause}`,
    { modelName, cause },
  );
}

/** Two rows can't have the same key. `target` has its columns as the database calls them. */
export function duplicateKey(modelName: string | undefined, target: readonly string[] | undefined, constraint?: string): Error {
  const fields = target?.map((name) => `\`${name}\``).join(',') ?? constraint;
  return knownError('P2002', `Unique constraint failed on the fields: (${fields})`, { modelName, target });
}

/** Somebody else was faster. The same work can succeed if it starts again. */
export function writeConflict(modelName?: string): Error {
  return knownError(
    'P2034',
    'Transaction failed due to a write conflict or a deadlock. Please retry your transaction',
    { modelName },
  );
}

/** What PostgreSQL says about a failed statement, as node-postgres passes it on. */
interface ServerError extends Error {
  code: string;
  severity: string;
  detail?: string;
  hint?: string;
  constraint?: string;
}

function isServerError(error: unknown): error is ServerError {
  return error instanceof Error && 'severity' in error && 'code' in error;
}

/** What PostgreSQL notices by itself if two transactions are in each other's way. */
const CONFLICTS = ['40001', '40P01'];

/** What it says to a change that was right in memory: a row isn't as it was read (see save.ts), or a new key is taken by now. */
const SAVE_CONFLICTS = ['22012', '23505'];

/** Whether a statement failed because somebody else has changed something in the meantime. */
export function isConflict(error: unknown, isSave: boolean): boolean {
  return isServerError(error) && (CONFLICTS.includes(error.code) || (isSave && SAVE_CONFLICTS.includes(error.code)));
}

/** What PostgreSQL says to a statement that isn't prepared after all, or that is prepared already. */
const PREPARED_OTHERWISE = ['26000', '42P05'];

/** Whether a statement failed only because another one before it, with the same text, was prepared in another way than expected. */
export function isPreparedOtherwise(error: unknown): boolean {
  return isServerError(error) && PREPARED_OTHERWISE.includes(error.code);
}

/** The columns in "Key (player_id, kind)=(1, 2) already exists." */
function columnsInDetail(detail: string | undefined): string[] | undefined {
  return /^Key \((.*?)\)=/.exec(detail ?? '')?.[1].split(', ').map((name) => name.replaceAll('"', ''));
}

/** A connection that could not be opened, or that was lost later. */
export function connectionError(reason: Error, wasOpen: boolean): Error {
  if (wasOpen) return knownError('P1017', `Server has closed the connection: ${reason.message}`);
  return new Prisma.PrismaClientInitializationError(`Can't reach database server: ${reason.message}`, clientVersion, 'P1001');
}

/** Turns an error of the database into the one Prisma would throw, because callers check for its codes. */
export function toPrismaError(error: unknown, modelName?: string): unknown {
  if (!isServerError(error)) return error;
  switch (error.code) {
    case '23505':
      return duplicateKey(modelName, columnsInDetail(error.detail), error.constraint);
    case '23503':
      return knownError('P2003', `Foreign key constraint violated on the constraint: \`${error.constraint}\``, {
        modelName,
        constraint: error.constraint,
      });
    case '40001':
      return writeConflict(modelName);
    case '42P01':
      return knownError('P2021', `The table does not exist in the current database: ${error.message}`, { modelName });
    case '22001':
      return knownError('P2000', "The provided value for the column is too long for the column's type. Column: (not available)", {
        modelName,
        column_name: '(not available)',
      });
  }
  // PostgreSQL's detail can hold a whole row, for example with a password hash. It should not end up in a log.
  return new Prisma.PrismaClientUnknownRequestError(
    `Error occurred during query execution: ${error.code} ${error.severity}: ${error.message}`,
    { clientVersion },
  );
}

/** For raw SQL, Prisma uses the same code whatever the database says. */
export function toRawQueryError(error: unknown): unknown {
  if (!isServerError(error)) return error;
  const { code, severity, detail, hint } = error;
  const message = [`${severity}: ${error.message}`, detail && `DETAIL: ${detail}`, hint && `HINT: ${hint}`].filter(Boolean).join('\n');
  return knownError('P2010', `Raw query failed. Code: \`${code}\`. Message: \`${message}\``, { code, message });
}
