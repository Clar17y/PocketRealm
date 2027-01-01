import { ENCOUNTER_SITE_CONSTANTS } from '@pocketrealm/shared';

/** What a room of a camp or a floor of the dungeon pays on top if the template wins it alone */
export const TEMPLATE_BONUS = `${Math.round((ENCOUNTER_SITE_CONSTANTS.AUTO_RESOLVE_DROP_MULTIPLIER - 1) * 100)}% more loot`;
