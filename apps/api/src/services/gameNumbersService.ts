import { prisma } from '@pocketrealm/database';
import {
  findInvalidGameNumbers,
  GAME_NUMBERS_MAX_AGE_MS,
  readGameNumbers,
  type GameNumbers,
} from '@pocketrealm/shared';
import { logger } from '../logger';

let latest: GameNumbers | undefined;
let latestReadAt = 0;
let running: Promise<GameNumbers> | undefined;

function isMissingTableError(err: unknown): boolean {
  return err instanceof Error && 'code' in err && err.code === 'P2021';
}

async function readTable(): Promise<GameNumbers> {
  const rows = await prisma.gameNumber.findMany({ select: { key: true, value: true } })
    .catch((err: unknown) => {
      if (isMissingTableError(err)) return [];
      throw err;
    });
  const values = Object.fromEntries(rows.map(({ key, value }) => [key, value]));

  const invalid = findInvalidGameNumbers(values);
  if (invalid.length > 0) {
    logger.warn({ keys: invalid }, 'Game numbers are missing or not allowed, using the original ones');
  }
  return readGameNumbers(values);
}

async function refresh(): Promise<GameNumbers> {
  const startedAt = Date.now();
  try {
    latest = await readTable();
  } catch (err) {
    if (!latest) throw err;
    logger.error({ err }, 'Reading the game numbers failed, keeping the last ones');
  } finally {
    latestReadAt = startedAt;
    running = undefined;
  }
  return latest;
}

/**
 * The numbers from the `game_numbers` table, read again when they are GAME_NUMBERS_MAX_AGE_MS old. If that fails, the last ones
 * stay in use. Each worker thread reads them for itself.
 * An action takes all its numbers from one call, before it changes anything. Caches ask for the revision each time.
 */
export async function getGameNumbers(): Promise<GameNumbers> {
  if (latest && !running && Date.now() - latestReadAt < GAME_NUMBERS_MAX_AGE_MS) return latest;

  running ??= refresh();
  return running;
}
