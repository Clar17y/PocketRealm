import { prisma } from '@pocketrealm/database';
import { EXPEDITION_THEMES } from '@pocketrealm/shared/constants/expeditionDefinitions';
import { BESTIARY_UNLOCK_CONSTANTS } from '@pocketrealm/shared';
import type { ExpeditionTheme, ExpeditionThemeMob } from '@pocketrealm/shared';
import { loadExpeditionTheme } from './expeditionHelpers';
import { getCachedExpeditionMobTemplates } from './staticDataCacheService';

type MobRole = 'trash' | 'elite' | 'caster' | 'add' | 'mini_boss' | 'final_boss';

interface ExpeditionBestiaryMob {
  mobTemplateId: string;
  name: string;
  role: MobRole;
  killCount: number;
  stats: { hp: number; attack: number; defence: number } | null;
  rotation: Array<{ round: number; actionName: string; targetMode: string }> | null;
}

interface ExpeditionBestiaryTheme {
  theme: string;
  themeName: string;
  attempted: boolean;
  mobs: ExpeditionBestiaryMob[];
}

interface ExpeditionBestiaryResponse {
  themes: ExpeditionBestiaryTheme[];
}

const { STATS_THRESHOLD, ROTATION_THRESHOLD } = BESTIARY_UNLOCK_CONSTANTS;

function getRotation(
  mob: ExpeditionThemeMob,
  role: MobRole,
  theme: ExpeditionTheme,
): Array<{ round: number; actionName: string; targetMode: string }> {
  if (role === 'final_boss') {
    const allActions = [
      ...theme.finalBoss.phase1,
      ...theme.finalBoss.phase2,
      ...theme.finalBoss.phase3,
    ];
    return allActions.map((a, i) => ({
      round: i + 1,
      actionName: a.actionId,
      targetMode: a.targetMode,
    }));
  }
  return mob.actionTemplate.map((a, i) => ({
    round: i + 1,
    actionName: a.actionId,
    targetMode: a.targetMode,
  }));
}

function getThemeMobRoster(theme: ExpeditionTheme): Array<{ mob: ExpeditionThemeMob; role: MobRole }> {
  const roster: Array<{ mob: ExpeditionThemeMob; role: MobRole }> = [];

  for (const m of theme.trash) roster.push({ mob: m, role: 'trash' });
  for (const m of theme.elites) roster.push({ mob: m, role: 'elite' });
  roster.push({ mob: theme.casterAdd, role: 'caster' });
  roster.push({ mob: theme.regularAdd, role: 'add' });
  roster.push({ mob: theme.miniBoss, role: 'mini_boss' });
  roster.push({ mob: theme.finalBoss.mob, role: 'final_boss' });

  return roster;
}

export async function getExpeditionBestiary(playerId: string): Promise<ExpeditionBestiaryResponse> {
  const [player, entries, templates] = await Promise.all([
    prisma.player.findUnique({ where: { id: playerId }, select: { seasonId: true } }),
    prisma.playerExpeditionBestiary.findMany({ where: { playerId } }),
    getCachedExpeditionMobTemplates(),
  ]);
  // Every season can have a template of its own for the same mob, so the kills of a mob add up by its name
  const nameById = new Map(templates.map(({ id, name }) => [id, name]));

  const killsByName = new Map<string, number>();
  const attemptedThemes = new Set<string>();
  for (const e of entries) {
    const name = nameById.get(e.mobTemplateId);
    if (name) killsByName.set(name, (killsByName.get(name) ?? 0) + e.killCount);
    attemptedThemes.add(e.theme);
  }

  const themes = await Promise.all(EXPEDITION_THEMES.map(async (definition): Promise<ExpeditionBestiaryTheme> => {
    const theme = await loadExpeditionTheme(definition, player?.seasonId ?? null);
    const roster = getThemeMobRoster(theme);
    const attempted = attemptedThemes.has(theme.id);

    const mobs: ExpeditionBestiaryMob[] = roster.map(({ mob, role }) => {
      const kills = killsByName.get(mob.name) ?? 0;
      return {
        mobTemplateId: mob.key,
        name: mob.name,
        role,
        killCount: kills,
        stats: kills >= STATS_THRESHOLD ? {
          hp: mob.hp,
          attack: mob.stats.attack,
          defence: mob.stats.defence,
        } : null,
        rotation: kills >= ROTATION_THRESHOLD
          ? getRotation(mob, role, theme)
          : null,
      };
    });

    return { theme: theme.id, themeName: theme.name, attempted, mobs };
  }));

  return { themes };
}
