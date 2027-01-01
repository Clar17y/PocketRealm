/** The code of a database error says what went wrong, for example P2002 if a key is taken. */
interface PrismaError {
  readonly code: string;
  readonly meta?: { readonly modelName?: string };
}

export function hasPrismaErrorCode(error: unknown, code: string): error is PrismaError {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
}
