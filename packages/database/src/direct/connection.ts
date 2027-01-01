import { Client, type ClientConfig, type CustomTypesConfig, type QueryArrayResult } from 'pg';
import { availableParallelism } from 'node:os';
import type { Duplex } from 'node:stream';
import { connectionError, knownError } from './errors';
import type { SqlText } from './values';

export type Answer = QueryArrayResult<SqlText[]>;

export interface Settings {
  readonly client: ClientConfig & { pipeline: boolean; enableChannelBinding: boolean };
  /** At most this many connections are open. */
  readonly connections: number;
  /** How long a statement waits for a free connection. */
  readonly poolTimeoutMs: number;
  /** Whether the database may keep prepared statements between two transactions. */
  readonly prepares: boolean;
}

/** Parameters that Prisma knows and this client doesn't. Somebody who sets one of them should not find it ignored. */
const UNSUPPORTED_PARAMETERS = [
  'sslcert', 'sslidentity', 'sslpassword', 'socket_timeout',
  'statement_cache_size', 'max_connection_lifetime', 'max_idle_connection_lifetime',
];

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1'];

/** Reads the same connection string as Prisma, with the same parameters and defaults. */
export function readSettings(connectionString: string): Settings {
  // The error of `new URL` would show the whole address, with the password.
  if (!URL.canParse(connectionString)) throw new Error("DATABASE_URL isn't a valid address. Special characters in the password have to be encoded.");
  const url = new URL(connectionString);
  const parameters = url.searchParams;
  const unknown = UNSUPPORTED_PARAMETERS.filter((name) => parameters.has(name));
  if ((parameters.get('schema') ?? 'public') !== 'public') unknown.push('schema');
  if (unknown.length > 0) {
    throw new Error(`The direct database client doesn't support ${unknown.join(', ')} in DATABASE_URL.`);
  }
  // Prisma's default is "prefer": it encrypts if the server can. This client can't try, so it has to be told.
  const host = parameters.get('host') ?? url.hostname.replace(/^\[|\]$/g, '');
  const isLocal = LOCAL_HOSTS.includes(host) || host.startsWith('/');
  const sslmode = parameters.get('sslmode') ?? (isLocal ? 'disable' : 'prefer');
  const encrypted = ['require', 'verify-ca', 'verify-full'].includes(sslmode);
  if (!encrypted && sslmode !== 'disable') {
    throw new Error('The direct database client needs sslmode=require or sslmode=disable in DATABASE_URL.');
  }
  const number = (name: string, fallback: number) => {
    const value = Number(parameters.get(name) ?? fallback);
    if (!(value >= 0)) throw new Error(`${name} in DATABASE_URL has to be a number.`);
    return value;
  };
  return {
    client: {
      host,
      port: Number(url.port || 5432),
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      database: decodeURIComponent(url.pathname.slice(1)),
      application_name: parameters.get('application_name') ?? undefined,
      options: parameters.get('options') ?? undefined,
      ssl: encrypted && { rejectUnauthorized: parameters.get('sslaccept') !== 'accept_invalid_certs' },
      enableChannelBinding: encrypted && parameters.get('channel_binding') === 'require',
      connectionTimeoutMillis: number('connect_timeout', 5) * 1000,
      keepAlive: true,
      pipeline: true,
    },
    connections: Math.max(2, number('connection_limit', availableParallelism() * 2 + 1)),
    poolTimeoutMs: number('pool_timeout', 10) * 1000,
    prepares: parameters.get('pgbouncer') !== 'true',
  };
}

/**
 * The most statements a connection keeps prepared. PostgreSQL needs up to 30 kB for each, on every connection. The game has
 * about a thousand and uses a few hundred all the time. Those come first, the others are planned each time.
 */
const MOST_PREPARED_STATEMENTS = 500;
const statementNames = new Map<string, string>();

function statementName(text: string): string | undefined {
  let name = statementNames.get(text);
  if (name === undefined && statementNames.size < MOST_PREPARED_STATEMENTS) {
    name = `direct_${statementNames.size + 1}`;
    statementNames.set(text, name);
  }
  return name;
}

/** The columns know how to read their text, see values.ts. */
const asText = { getTypeParser: () => (text: string) => text } as unknown as CustomTypesConfig;

/** Like Prisma, don't trust a connection after five idle minutes. Something on the way may have dropped it without a word. */
const MOST_IDLE_MS = 300_000;

/** One connection. Statements can follow each other without waiting for answers, and PostgreSQL answers them in order. */
export class Connection {
  /** How many statements are on the way. */
  waiting = 0;
  /** Whether its next packet is being filled. */
  isFilling = false;
  private readonly client: Client;
  private lastUse = Date.now();
  private wasOpen = false;
  private lost: Error | undefined;
  /** The names of the statements that are prepared here. */
  private readonly prepared = new Set<string>();
  /** The names of those that are still on the way. They aren't prepared if their transaction fails, so nobody else relies on them. */
  private readonly preparing = new Set<string>();

  constructor(private readonly settings: Settings, private readonly onLost: (connection: Connection) => void) {
    this.client = new Client(settings.client);
    this.client.on('error', (error) => this.lose(error));
    this.client.on('end', () => this.lose(new Error('it was ended')));
    this.client.connect().then(() => { this.wasOpen = true; }, (error: Error) => {
      this.lose(error);
      // After a failed login the socket can stay open, and the statements that wait for the connection would wait on.
      this.socket.destroy();
    });
  }

  get isLost(): boolean {
    return this.lost !== undefined;
  }

  get isStale(): boolean {
    return this.waiting === 0 && Date.now() - this.lastUse > MOST_IDLE_MS;
  }

  /** Gives up a stale connection. */
  discard(): void {
    this.lose(new Error('it was idle for too long'));
    this.client.end().catch(() => undefined);
  }

  async query(text: string, values: SqlText[]): Promise<Answer> {
    const name = this.settings.prepares ? statementName(text) : undefined;
    if (name === undefined || this.prepared.has(name)) return this.ask(name, text, values);
    if (this.preparing.has(name)) return this.ask(undefined, text, values);
    this.preparing.add(name);
    try {
      const answer = await this.ask(name, text, values);
      this.prepared.add(name);
      return answer;
    } finally {
      this.preparing.delete(name);
    }
  }

  /** BEGIN, COMMIT or ROLLBACK. */
  async command(text: string): Promise<void> {
    await this.send(() => this.client.query(text));
  }

  async close(): Promise<void> {
    this.socket.ref();
    await this.client.end();
  }

  private ask(name: string | undefined, text: string, values: SqlText[]): Promise<Answer> {
    return this.send(() => this.client.query<SqlText[]>({ name, text, values, types: asText, rowMode: 'array' }));
  }

  private async send<T>(submit: () => Promise<T>): Promise<T> {
    if (this.lost) throw this.lost;
    this.fill();
    // An idle connection doesn't keep a script from ending.
    if (this.waiting++ === 0) this.socket.ref();
    try {
      return await submit();
    } catch (error) {
      // After such an error PostgreSQL closes the connection.
      if ((error as { severity?: string }).severity === 'FATAL') this.lose(error as Error);
      throw this.lost ?? error;
    } finally {
      if (--this.waiting === 0) {
        this.lastUse = Date.now();
        this.socket.unref();
      }
    }
  }

  private lose(reason: Error): void {
    if (this.lost) return;
    this.lost = connectionError(reason, this.wasOpen);
    this.onLost(this);
  }

  /** Statements of the same round of the event loop go out in one packet, because every packet costs processor time. */
  private fill(): void {
    if (this.isFilling) return;
    this.isFilling = true;
    const { socket } = this;
    socket.cork();
    setImmediate(() => {
      this.isFilling = false;
      socket.uncork();
    });
  }

  private get socket(): Duplex & { ref(): void; unref(): void } {
    return this.client.connection.stream as Duplex & { ref(): void; unref(): void };
  }
}

/** At most this many connections are shared by all reads. */
const MOST_READERS = 4;

interface Waiter {
  accept(connection: Connection): void;
}

/**
 * Reads share a few connections, because they never wait for a lock. Everything else borrows a connection of its own:
 * a write, a transaction and raw SQL can wait for a lock or take long, and would hold up whatever is sent behind them.
 */
export class Pool {
  private readonly readers: Connection[] = [];
  private readonly mostReaders: number;
  private readonly idle: Connection[] = [];
  private readonly mostBorrowed: number;
  private borrowable = 0;
  private readonly line: Waiter[] = [];

  constructor(private readonly settings: Settings) {
    this.mostReaders = Math.min(MOST_READERS, Math.floor(settings.connections / 2));
    this.mostBorrowed = settings.connections - this.mostReaders;
  }

  /** The shared connection whose packet is being filled, or else the one with the shortest queue. */
  reader(): Connection {
    const filling = this.readers.find((connection) => connection.isFilling);
    if (filling) return filling;
    let best = this.readers.reduce<Connection | undefined>(
      (left, right) => (left && left.waiting <= right.waiting ? left : right),
      undefined,
    );
    if ((!best || best.waiting > 0) && this.readers.length < this.mostReaders) {
      best = new Connection(this.settings, (lost) => {
        this.readers.splice(this.readers.indexOf(lost), 1);
      });
      this.readers.push(best);
    }
    if (!best!.isStale) return best!;
    best!.discard();
    return this.reader();
  }

  /** A connection of one's own. It has to be given back with `release`. */
  async borrow(timeoutMs = this.settings.poolTimeoutMs): Promise<Connection> {
    const idle = this.idle.pop();
    if (idle && !idle.isStale) return idle;
    idle?.discard();
    if (this.borrowable < this.mostBorrowed) return this.openBorrowable();
    return new Promise((resolve, reject) => {
      let timer: NodeJS.Timeout | undefined;
      const waiter: Waiter = {
        accept(connection) {
          clearTimeout(timer);
          resolve(connection);
        },
      };
      this.line.push(waiter);
      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          this.line.splice(this.line.indexOf(waiter), 1);
          reject(knownError('P2024', 'Timed out fetching a new connection from the connection pool. ' +
            `(Current connection pool timeout: ${timeoutMs / 1000}, connection limit: ${this.settings.connections})`));
        }, timeoutMs);
      }
    });
  }

  release(connection: Connection): void {
    if (connection.isLost) return;
    const next = this.line.shift();
    if (next) next.accept(connection);
    else this.idle.push(connection);
  }

  async close(): Promise<void> {
    await Promise.all([...this.readers, ...this.idle].map((connection) => connection.close()));
  }

  private openBorrowable(): Connection {
    this.borrowable++;
    return new Connection(this.settings, (lost) => {
      this.borrowable--;
      const place = this.idle.indexOf(lost);
      if (place >= 0) this.idle.splice(place, 1);
      this.line.shift()?.accept(this.openBorrowable());
    });
  }
}
