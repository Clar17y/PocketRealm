import { Prisma } from '@prisma/client';
import { type Decode, decoderFor } from './values';

export interface Column {
  readonly kind: 'column';
  /** The name in the Prisma schema. */
  readonly name: string;
  /** Its place among the columns of its table. */
  readonly index: number;
  /** The quoted name in the database. */
  readonly sql: string;
  /** Prisma's type, or `enum`. */
  readonly type: string;
  /** PostgreSQL's type. */
  readonly sqlType: string;
  readonly isList: boolean;
  /** Whether it always has a value. */
  readonly isRequired: boolean;
  readonly isUpdatedAt: boolean;
  /** A fixed value, or `{ name }` for a function such as uuid(). */
  readonly default: unknown;
  readonly decode: Decode;
}

export interface Relation {
  readonly kind: 'relation';
  readonly name: string;
  readonly isList: boolean;
  /** False if a row can be without a partner. */
  readonly isRequired: boolean;
  /** True if this table holds the reference. */
  readonly isOwner: boolean;
  readonly target: Model;
  /** The columns that belong together, in this table and in the target. */
  readonly here: readonly Column[];
  readonly there: readonly Column[];
}

export interface Model {
  readonly name: string;
  /** How the client calls it, for example `playerSkill`. */
  readonly accessor: string;
  /** The quoted name in the database, with the schema. A pooler can hand over a connection on which the search path was changed. */
  readonly table: string;
  readonly columns: readonly Column[];
  readonly key: readonly Column[];
  /** Whatever names at most one row: the key, unique columns and unique groups of columns. */
  readonly uniques: ReadonlyMap<string, readonly Column[]>;
  readonly fields: ReadonlyMap<string, Column | Relation>;
}

const SQL_TYPES: Record<string, string> = {
  String: 'text',
  Int: 'integer',
  BigInt: 'bigint',
  Float: 'double precision',
  Decimal: 'numeric',
  Boolean: 'boolean',
  DateTime: 'timestamp',
  Json: 'jsonb',
};

/** Reads tables, columns and relations from the generated Prisma client, so the Prisma schema stays the only source. */
function readModels(): Iterable<Model> {
  const { models: sources, enums } = Prisma.dmmf.datamodel;
  const enumNames = new Map(enums.map((source) => [source.name, `"public"."${source.dbName ?? source.name}"`]));
  const models = new Map<string, Model & { fields: Map<string, Column | Relation> }>();

  for (const source of sources) {
    const columns: Column[] = [];
    for (const field of source.fields) {
      if (field.kind !== 'scalar' && field.kind !== 'enum') continue;
      const isDate = field.nativeType?.[0] === 'Date';
      const isEnum = field.kind === 'enum';
      columns.push({
        kind: 'column',
        name: field.name,
        index: columns.length,
        sql: `"${field.dbName ?? field.name}"`,
        type: isEnum ? 'enum' : field.type,
        sqlType: isDate ? 'date' : enumNames.get(field.type) ?? SQL_TYPES[field.type],
        isList: field.isList,
        isRequired: field.isRequired,
        isUpdatedAt: field.isUpdatedAt ?? false,
        default: field.default,
        decode: decoderFor(isDate ? 'Date' : field.type, isEnum, field.isList),
      });
    }

    const fields = new Map<string, Column | Relation>(columns.map((column) => [column.name, column]));
    const named = (names: readonly string[]) => names.map((name) => fields.get(name) as Column);
    const uniques = new Map<string, readonly Column[]>();
    for (const field of source.fields) {
      if (field.isId || field.isUnique) uniques.set(field.name, named([field.name]));
    }
    for (const group of [...(source.primaryKey ? [source.primaryKey] : []), ...source.uniqueIndexes]) {
      if (group.fields.length > 1) uniques.set(group.name ?? group.fields.join('_'), named(group.fields));
    }
    const key = source.primaryKey?.fields ?? source.fields.filter((field) => field.isId).map((field) => field.name);
    models.set(source.name, {
      name: source.name,
      accessor: source.name[0].toLowerCase() + source.name.slice(1),
      table: `"public"."${source.dbName ?? source.name}"`,
      columns,
      key: named(key),
      uniques,
      fields,
    });
  }

  for (const source of sources) {
    const model = models.get(source.name)!;
    for (const field of source.fields) {
      if (field.kind !== 'object') continue;
      const target = models.get(field.type)!;
      const isOwner = Boolean(field.relationFromFields?.length);
      // Only one of the two sides names the columns.
      const owner = isOwner
        ? field
        : sources.find((other) => other.name === field.type)!.fields
            .find((other) => other.relationName === field.relationName && other.relationFromFields?.length);
      if (!owner) continue;
      const from = (isOwner ? model : target);
      const to = (isOwner ? target : model);
      const references = owner.relationFromFields!.map((name) => from.fields.get(name) as Column);
      const referenced = owner.relationToFields!.map((name) => to.fields.get(name) as Column);
      model.fields.set(field.name, {
        kind: 'relation',
        name: field.name,
        isList: field.isList,
        isRequired: field.isRequired,
        isOwner,
        target,
        here: isOwner ? references : referenced,
        there: isOwner ? referenced : references,
      });
    }
  }
  return models.values();
}

/** All tables by their accessors. */
export const models: ReadonlyMap<string, Model> = new Map([...readModels()].map((model) => [model.accessor, model]));

/** These tables and all others in which PostgreSQL also deletes or changes rows if somebody deletes rows of these. */
export function reachedByDeletion(deleted: readonly Model[]): ReadonlySet<Model> {
  const reached = new Set(deleted);
  // The loop also comes to the tables that it adds.
  for (const { fields } of reached) {
    for (const field of fields.values()) {
      if (field.kind === 'relation' && !field.isOwner) reached.add(field.target);
    }
  }
  return reached;
}
