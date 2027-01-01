import { Prisma } from '@prisma/client';
import { invalid, unsupported } from './errors';
import type { Column } from './model';

/** A value the way PostgreSQL writes it. */
export type SqlText = string | null;
export type Decode = (text: string) => unknown;

// ---------------------------------------------------------------------------
// From PostgreSQL
// ---------------------------------------------------------------------------

/** "2026-12-30 18:05:09.123", always UTC because the columns have no time zone. */
const timestamp: Decode = (text) => new Date(`${text.replace(' ', 'T')}Z`);

/** "2026-12-30 18:05:09.123+00", from raw SQL such as NOW(). */
const timestampWithZone: Decode = (text) => new Date(text.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00'));

/** "{a,"b c",NULL}" */
function arrayItems(text: string): SqlText[] {
  const items: SqlText[] = [];
  for (const [, quoted, bare] of text.slice(1, -1).matchAll(/"((?:[^"\\]|\\.)*)"|([^,]+)/g)) {
    if (quoted !== undefined) items.push(quoted.replace(/\\(.)/g, '$1'));
    else items.push(bare === 'NULL' ? null : bare);
  }
  return items;
}

function listOf(decode: Decode): Decode {
  return (text) => arrayItems(text).map((item) => (item === null ? null : decode(item)));
}

/** Prisma keeps 16 digits of a number, so 0.1 + 0.2 is stored as 0.3. */
function rounded(value: number): number {
  return Number(value.toPrecision(16));
}

const decoders: Record<string, Decode> = {
  String: (text) => text,
  Int: Number,
  BigInt: BigInt,
  Float: (text) => (text.length > 16 ? rounded(Number(text)) : Number(text)),
  Decimal: (text) => new Prisma.Decimal(text),
  Boolean: (text) => text === 't',
  DateTime: timestamp,
  Date: (text) => new Date(text),
  Json: (text) => JSON.parse(text) as unknown,
};

export function decoderFor(type: string, isEnum: boolean, isList: boolean): Decode {
  const decode = decoders[isEnum ? 'String' : type];
  if (!decode) return () => unsupported(`the column type ${type}`);
  return isList ? listOf(decode) : decode;
}

/** In raw SQL, Prisma doesn't round, and it has no NaN and no infinity. */
const rawFloat: Decode = (text) => (Number.isFinite(Number(text)) ? Number(text) : null);

/** Results of raw SQL come with PostgreSQL's own number for each type, and with another one for lists of it. */
const RAW_TYPES: readonly [oid: number, listOid: number, decode: Decode][] = [
  [16, 1000, decoders.Boolean],
  [19, 1003, decoders.String],
  [20, 1016, decoders.BigInt],
  [21, 1005, decoders.Int],
  [23, 1007, decoders.Int],
  [25, 1009, decoders.String],
  [26, 1028, decoders.BigInt],
  [114, 199, decoders.Json],
  [700, 1021, rawFloat],
  [701, 1022, rawFloat],
  [1042, 1014, decoders.String],
  [1043, 1015, decoders.String],
  [1082, 1182, decoders.Date],
  [1114, 1115, timestamp],
  [1184, 1185, timestampWithZone],
  [1700, 1231, decoders.Decimal],
  [2950, 2951, decoders.String],
  [3802, 3807, decoders.Json],
];
const rawDecoders = new Map(
  RAW_TYPES.flatMap(([oid, listOid, decode]): [number, Decode][] => [[oid, decode], [listOid, listOf(decode)]]),
);

/** From here on the types are this database's own. They are enums. */
const FIRST_OWN_OID = 16384;

export function rawDecoder(oid: number): Decode {
  return rawDecoders.get(oid)
    ?? (oid >= FIRST_OWN_OID ? decoders.String : () => unsupported(`PostgreSQL's type ${oid} in the answer to raw SQL`));
}

// ---------------------------------------------------------------------------
// To PostgreSQL
// ---------------------------------------------------------------------------

export function arrayLiteral(items: readonly SqlText[]): string {
  const quoted = items.map((item) => (item === null ? 'NULL' : `"${item.replace(/["\\]/g, '\\$&')}"`));
  return `{${quoted.join(',')}}`;
}

/** Like Prisma, takes a number that isn't one, such as NaN, for a missing value. */
export function isMissing(value: unknown): boolean {
  return value === null || (typeof value === 'number' && !Number.isFinite(value));
}

/** Half of a character that needs two units, such as an emoji. UTF-8 can't hold it, so it would turn into another character. */
const HALF_CHARACTER = /\p{Surrogate}/u;

function plainText(value: string): string {
  return HALF_CHARACTER.test(value) ? invalid('Invalid value provided: the text contains half a character.') : value;
}

/** Without a time zone, the meaning would depend on this machine. */
const DATE_TEXT = /^\d{4}-\d\d-\d\d[t ]\d\d:\d\d:\d\d(\.\d+)?(z|[+-]\d\d:\d\d)$/i;

function isoText(value: Date, name: string): string {
  return Number.isNaN(value.getTime()) ? invalid(`Argument \`${name}\`: the provided Date object is invalid.`) : value.toISOString();
}

/** Writes the values that JSON doesn't know like Prisma, and refuses the same ones. */
function jsonItem(this: Record<string, unknown>, key: string, item: unknown): unknown {
  const value = this[key];
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return Number.isSafeInteger(value) ? value : rounded(value);
  if (typeof value === 'bigint') return String(value);
  if (typeof value === 'function' || typeof value === 'symbol' || (value === undefined && Array.isArray(this))) {
    return invalid(`Invalid value for argument \`${key}\`: JSON has no place for ${typeof value}.`);
  }
  if (Prisma.Decimal.isDecimal(value)) return value.toNumber();
  if (value instanceof Date) return isoText(value, key);
  if (value instanceof Uint8Array) return Buffer.from(value).toString('base64');
  return item;
}

function jsonText(value: unknown): string {
  return JSON.stringify(value, jsonItem);
}

function scalarText(column: Column, value: unknown): SqlText {
  switch (column.type) {
    case 'Int':
      // Prisma cuts a fraction off without a word.
      if (typeof value === 'number') return String(Math.trunc(value));
      break;
    case 'BigInt':
      if (typeof value === 'bigint' || Number.isInteger(value)) return String(value);
      break;
    case 'Float':
      if (typeof value === 'number') return String(rounded(value));
      break;
    case 'Decimal':
      if (Prisma.Decimal.isDecimal(value)) return value.toFixed();
      if (typeof value === 'number' || typeof value === 'string') return new Prisma.Decimal(value).toFixed();
      break;
    case 'Boolean':
      if (typeof value === 'boolean') return String(value);
      break;
    case 'DateTime':
      if (value instanceof Date) return isoText(value, column.name);
      if (typeof value === 'string' && DATE_TEXT.test(value)) return isoText(new Date(value), column.name);
      break;
    default:
      // Text and enums.
      if (typeof value === 'string') return plainText(value);
  }
  return invalid(`Argument \`${column.name}\`: Invalid value provided. Expected ${column.type}, provided ${typeof value}.`);
}

/** A value for a column as text. PostgreSQL knows the type from the column. */
export function encode(column: Column, value: unknown): SqlText {
  const isJson = column.type === 'Json';
  if (isJson ? value === Prisma.DbNull : isMissing(value)) {
    return column.isRequired ? invalid(`Argument \`${column.name}\` must not be null.`) : null;
  }
  if (isJson) return value === Prisma.JsonNull ? 'null' : jsonText(value);
  if (!column.isList) return scalarText(column, value);
  if (!Array.isArray(value)) return invalid(`Argument \`${column.name}\`: Invalid value provided. Expected a list.`);
  return arrayLiteral(value.map((item) => scalarText(column, item)));
}

/** PostgreSQL keeps the keys of an object in this order: first the short ones, then by the alphabet. */
function withSortedKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withSortedKeys);
  if (typeof value !== 'object' || value === null) return value;
  const entries = Object.entries(value).sort(([a], [b]) => Buffer.byteLength(a) - Buffer.byteLength(b) || (a < b ? -1 : 1));
  return Object.fromEntries(entries.map(([key, item]) => [key, withSortedKeys(item)]));
}

/** PostgreSQL refuses most numbers from here on. */
const TOO_BIG: Record<string, number> = { Int: 2 ** 31, BigInt: 2 ** 63, Float: Infinity };

/** What PostgreSQL would answer if it had already stored this value. */
export function asStored(column: Column, text: SqlText): SqlText {
  if (text === null || column.isList) return text;
  switch (column.type) {
    case 'Int':
    case 'BigInt':
    case 'Float': return Math.abs(Number(text)) < TOO_BIG[column.type] ? text : unsupported('such a big number in memory');
    case 'Boolean': return text[0];
    case 'DateTime': return column.sqlType === 'date' ? text.slice(0, 10) : text.replace('T', ' ').replace(/\.?0*Z$/, '');
    case 'Json': return JSON.stringify(withSortedKeys(JSON.parse(text)));
    default: return text;
  }
}

/** The type that Prisma gives a value in raw SQL. It decides about the type of the result, for example of `level + ${1}`. */
export function rawType(value: unknown): string | undefined {
  if (value === undefined || isMissing(value)) return undefined;
  switch (typeof value) {
    case 'string': return 'text';
    case 'boolean': return 'boolean';
    case 'bigint': return 'bigint';
    case 'number': return Number.isInteger(value) && Math.abs(value) < 2 ** 63 ? 'bigint' : 'numeric';
  }
  if (value instanceof Uint8Array) return unsupported('bytes in raw SQL');
  if (value instanceof Date) return 'timestamptz';
  if (Prisma.Decimal.isDecimal(value)) return 'numeric';
  if (!Array.isArray(value)) return 'jsonb';
  const [type, ...others] = new Set(value.map(rawType));
  return type && others.length === 0 ? `${type}[]` : undefined;
}

export function encodeRaw(value: unknown): SqlText {
  if (value === undefined || isMissing(value)) return null;
  if (typeof value === 'string') return plainText(value);
  if (typeof value === 'number') return String(Number.isInteger(value) ? value : rounded(value));
  if (value instanceof Date) return isoText(value, 'raw value');
  if (typeof value !== 'object') return String(value);
  if (Prisma.Decimal.isDecimal(value)) return value.toFixed();
  if (Array.isArray(value)) return arrayLiteral(value.map(encodeRaw));
  return JSON.stringify(value);
}
