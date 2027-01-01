import { readCookie, writeCookie } from './sharedCookie';

/** Everything that is shown or counted only once per browser. */
const SEEN_KEYS = [
  'lastSeenChangelog',
  'pr_tracked_first_combat',
  'pr_tracked_first_craft',
  'forgeTutorialSeen',
  'lootOverflowTutorialSeen',
  'skillTreeTutorialSeen',
  'stashTutorialSeen',
  'templateTutorialSeen',
  'xpRateTutorialSeen',
  'howto_achievements',
  'howto_bestiary',
  'howto_casino',
  'howto_dungeon',
  'howto_encounter_sites',
  'howto_equipment',
  'howto_guild',
  'howto_quests',
  'howto_raids',
  'howto_training',
  'howto_world_events',
  'howto_zones',
] as const;

export type SeenKey = (typeof SEEN_KEYS)[number];

const SEEN_COOKIE = 'pocketrealm_seen';

function readShared(): URLSearchParams {
  return new URLSearchParams(readCookie(SEEN_COOKIE) ?? '');
}

/** What this website or the one of another backend remembers. */
export function getSeen(key: SeenKey): string | null {
  return readShared().get(key) ?? localStorage.getItem(key);
}

/** Remembers it in a cookie for all websites and in localStorage for this one, where Safari can keep it longer. */
export function setSeen(key: SeenKey, value = '1'): void {
  localStorage.setItem(key, value);

  const shared = readShared();
  shared.set(key, value);
  writeCookie(SEEN_COOKIE, shared.toString());
}

/** Brings this website and the others to the same state, and renews the cookie. */
export function shareSeen(): void {
  const shared = readShared();
  for (const key of SEEN_KEYS) {
    // Two values only differ for the news. Theirs is a version, and the newer one counts.
    const [value] = [shared.get(key) ?? '', localStorage.getItem(key) ?? '']
      .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
    if (!value) continue;

    shared.set(key, value);
    localStorage.setItem(key, value);
  }
  writeCookie(SEEN_COOKIE, shared.toString());
}
