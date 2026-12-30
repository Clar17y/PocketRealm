import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { readSettings } from './connection';

describe('readSettings', () => {
  it('reads a connection string like Prisma', () => {
    const settings = readSettings(
      'postgresql://us%40er:p%3Aw@db.example.test:6543/game?sslmode=require&pgbouncer=true&connection_limit=20&pool_timeout=15&connect_timeout=3&application_name=api',
    );
    expect(settings).toMatchObject({
      client: {
        host: 'db.example.test',
        port: 6543,
        user: 'us@er',
        password: 'p:w',
        database: 'game',
        application_name: 'api',
        ssl: { rejectUnauthorized: true },
        connectionTimeoutMillis: 3000,
      },
      connections: 20,
      poolTimeoutMs: 15_000,
      prepares: false,
    });
  });

  it('uses the defaults of Prisma', () => {
    const settings = readSettings('postgresql://postgres@localhost/game');
    expect(settings).toMatchObject({
      client: { port: 5432, ssl: false, connectionTimeoutMillis: 5000 },
      poolTimeoutMs: 10_000,
      prepares: true,
    });
    expect(settings.connections).toBeGreaterThanOrEqual(3);
  });

  it('checks certificates unless the connection string says otherwise', () => {
    const ssl = (parameters: string) => readSettings(`postgresql://postgres@localhost/game?${parameters}`).client.ssl;
    expect(ssl('sslmode=require')).toEqual({ rejectUnauthorized: true });
    expect(ssl('sslmode=require&sslaccept=accept_invalid_certs')).toEqual({ rejectUnauthorized: false });
    expect(ssl('sslmode=disable')).toBe(false);
  });

  it('wants to be told where Prisma would try whether the server can encrypt', () => {
    expect(() => readSettings('postgresql://postgres@db.example.test/game')).toThrow('sslmode=require');
    expect(() => readSettings('postgresql://postgres@localhost/game?sslmode=prefer')).toThrow('sslmode=require');
    expect(() => readSettings('postgresql://postgres@localhost/game?host=db.example.test')).toThrow('sslmode=require');
    expect(readSettings('postgresql://postgres@db.example.test/game?sslmode=disable').client.ssl).toBe(false);
    expect(readSettings('postgresql://postgres@localhost/game?host=/var/run/postgresql').client).toMatchObject({ host: '/var/run/postgresql', ssl: false });
  });

  it('keeps the password out of its errors', () => {
    try {
      readSettings('postgresql://user:pa/SECRET@db.example.test/game');
      expect.unreachable();
    } catch (error) {
      expect(inspect(error)).toContain('DATABASE_URL');
      expect(inspect(error)).not.toContain('SECRET');
    }
  });

  it('refuses what it would have to ignore', () => {
    expect(() => readSettings(undefined)).toThrow('DATABASE_URL');
    expect(() => readSettings('postgresql://localhost/game?sslcert=file.pem&socket_timeout=5')).toThrow('sslcert, socket_timeout');
    expect(() => readSettings('postgresql://localhost/game?schema=other')).toThrow('schema');
    expect(() => readSettings('postgresql://localhost/game?connection_limit=many')).toThrow('connection_limit');
    expect(readSettings('postgresql://localhost/game?schema=public').client.database).toBe('game');
  });
});
