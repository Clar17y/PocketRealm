import { BOSS_ACTION_DEFINITIONS } from '@pocketrealm/shared/constants/bossTemplateDefinitions';
import { BASE_ACTION_DEFINITIONS } from '@pocketrealm/shared/constants/combatActionDefinitions';
import { ENCOUNTER_SITE_ROLE_CONSTANTS } from '@pocketrealm/shared';
import type { MobTemplate, SpellAction, ActionDefinition } from '@pocketrealm/shared';

import { mobToCombatantStats } from './damageCalculator';
import type { TemplateCombatant } from './templateCombatEngine';

const { lightDamage, spikeDamage } = ENCOUNTER_SITE_ROLE_CONSTANTS.ROLE_ACTION_MULTIPLIERS.trash;

/** One of so many attacks in a row is strong and announced. */
const ATTACKS_PER_STRONG_ONE = 3;

function getSpells(mob: MobTemplate, prefixSpells: SpellAction[] = []): SpellAction[] {
  return [...(mob.spellPattern || []), ...prefixSpells];
}

function spellActionId({ name, damage }: SpellAction, isStrong: boolean): string {
  const id = `mob_spell_${name.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
  return damage && isStrong ? `${id}_strong` : id;
}

/** Picks the strong one of every three attacks: a spell if there is one among them, or else the last of the three. */
function findStrongAttacks(moves: (SpellAction | undefined)[]): Set<number> {
  const attacks = moves.flatMap((spell, index) => (!spell || spell.damage ? [{ index, spell }] : []));
  const strong = new Set<number>();
  for (let i = 0; i < attacks.length; i += ATTACKS_PER_STRONG_ONE) {
    const attacksInARow = attacks.slice(i, i + ATTACKS_PER_STRONG_ONE);
    strong.add((attacksInARow.find(({ spell }) => spell) ?? attacksInARow[attacksInARow.length - 1]).index);
  }
  return strong;
}

/**
 * Convert a mob's spellPattern into the steps that it repeats: its spells in
 * their rounds and normal attacks in the others. One of three attacks is a
 * strong one that the mob announces, the other two are light, so that they do
 * as much damage together as three normal attacks.
 *
 * The mob starts at one of its first three steps, so that nobody can count out
 * when the strong attack comes.
 */
export function mobToTemplate(
  mob: MobTemplate,
  prefixSpells?: SpellAction[],
  random: () => number = Math.random,
): TemplateCombatant['template'] {
  const spells = getSpells(mob, prefixSpells);
  const rounds = Math.max(1, ...spells.map(({ round }) => round));
  const cycle = Array.from({ length: rounds }, (_, i) => spells.find(({ round }) => round === i + 1));
  // Three times over, so that it ends with the last of three attacks
  const moves = Array.from({ length: ATTACKS_PER_STRONG_ONE }, () => cycle).flat();
  const strongAttacks = findStrongAttacks(moves);
  const start = Math.floor(random() * ATTACKS_PER_STRONG_ONE);

  return moves.map((_, i) => {
    const index = (start + i) % moves.length;
    const spell = moves[index];
    const isStrong = strongAttacks.has(index);
    return {
      id: `mob-slot-${i}`,
      sortOrder: i,
      actionId: spell ? spellActionId(spell, isStrong) : isStrong ? 'trash_heavy_blow' : 'trash_attack',
      ...(isStrong && { isTelegraphed: true }),
    };
  });
}

/**
 * Build action definitions for a mob's spells merged with the base definitions.
 * A spell that does damage has a light and a strong version.
 */
export function buildMobActionDefinitions(
  mob: MobTemplate,
  prefixSpells?: SpellAction[],
): Record<string, ActionDefinition> {
  const { trash_attack, trash_heavy_blow } = BOSS_ACTION_DEFINITIONS;
  const defs: Record<string, ActionDefinition> = { ...BASE_ACTION_DEFINITIONS, trash_attack, trash_heavy_blow };

  for (const spell of getSpells(mob, prefixSpells)) {
    for (const isStrong of spell.damage ? [false, true] : [false]) {
      const actionId = spellActionId(spell, isStrong);
      defs[actionId] = {
        id: actionId,
        name: spell.name,
        description: `Mob spell: ${spell.name}`,
        actionType: spell.damage ? 'damage_spell' : spell.heal ? 'heal_self' : 'buff',
        category: spell.damage ? 'offensive' : 'supportive',
        cost: { stamina: 0, mana: 0 },
        damageMultiplier: spell.damage ? (isStrong ? spikeDamage : lightDamage) : undefined,
        damageType: 'magic',
        healFlat: spell.heal,
        effect: spell.effects?.[0] ? {
          name: spell.name,
          stat: spell.effects[0].stat,
          modifier: spell.effects[0].modifier,
          duration: spell.effects[0].duration,
          isDebuff: spell.effects[0].modifier < 0,
        } : undefined,
        isChanneling: !!(spell.heal || (spell.effects && !spell.damage)),
      };
    }
  }

  return defs;
}

/**
 * Build a complete TemplateCombatant from a MobTemplate.
 * Mobs get infinite resources so their template always executes.
 */
export function mobToTemplateCombatant(
  mob: MobTemplate & { currentHp?: number; maxHp?: number },
  prefixSpells?: SpellAction[],
): TemplateCombatant {
  const stats = mobToCombatantStats(mob);
  return {
    id: mob.id,
    name: mob.name,
    stats,
    template: mobToTemplate(mob, prefixSpells),
    stamina: Infinity,
    maxStamina: Infinity,
    staminaRegenPerRound: 0,
    mana: Infinity,
    maxMana: Infinity,
    manaRegenPerRound: 0,
    actionDefinitions: buildMobActionDefinitions(mob, prefixSpells),
  };
}
