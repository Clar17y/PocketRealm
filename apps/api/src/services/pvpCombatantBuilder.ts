import { prisma } from '@pocketrealm/database';
import {
  buildPlayerCombatStats, calculateMaxHp,
  calculateMaxStamina, calculateStaminaRegenPerRound,
  calculateMaxMana, calculateManaRegenPerRound,
} from '@pocketrealm/game-engine';
import type { SkillType } from '@pocketrealm/shared';
import { normalizePlayerAttributes } from './attributesService';
import { buildPlayerTemplateCombatant } from './combatOrchestrationService';
import { getSkillLevels, getMainHandAttackSkill, buildPerActionScaling } from './combatStatsService';
import { getActiveTemplate } from './combatTemplateService';
import { getEquipmentStats } from './equipmentService';
import { getGameNumbers } from './gameNumbersService';
import { getHpState } from './hpService';
import { getResourceState } from './resourceService';
import { deriveUnlockedActions, getSkillPoints } from './skillPointService';
import { skillPointAllocationsSchema } from '../utils/jsonColumnSchemas';

export type AttackStyle = 'melee' | 'ranged' | 'magic';

interface BuildPvpCombatantOptions {
  readOnlySkillAllocation?: boolean;
}

/** Determine attack style from main-hand weapon's required skill. */
export async function getAttackStyle(playerId: string): Promise<AttackStyle> {
  const mainHand = await prisma.playerEquipment.findUnique({
    where: { playerId_slot: { playerId, slot: 'main_hand' } },
    select: { item: { select: { template: { select: { requiredSkill: true } } } } },
  });
  const reqSkill = mainHand?.item?.template?.requiredSkill as string | null;
  if (reqSkill === 'ranged') return 'ranged';
  if (reqSkill === 'magic') return 'magic';
  return 'melee';
}

async function getReadonlyUnlockedActions(playerId: string): Promise<string[]> {
  const record = await prisma.skillPointAllocation.findUnique({
    where: { playerId },
    select: { allocations: true },
  });
  const allocations = skillPointAllocationsSchema.catch({}).parse(record?.allocations ?? {});

  return deriveUnlockedActions(allocations);
}

/**
 * Build a TemplateCombatant for PvP-style combat (arena, spar).
 *
 * @param useCurrentResources  true = attacker (live HP/stamina/mana),
 *                              false = defender ghost (max everything)
 */
export async function buildPvpCombatant(
  playerId: string,
  username: string,
  useCurrentResources: boolean,
  options: BuildPvpCombatantOptions = {},
) {
  const unlockedActionsPromise = options.readOnlySkillAllocation
    ? getReadonlyUnlockedActions(playerId)
    : getSkillPoints(playerId).then((skillPoints) => skillPoints.unlockedActions);

  const [player, equipStats, weaponRequiredSkill, template, unlockedActions, levels, numbers] = await Promise.all([
    prisma.player.findUniqueOrThrow({
      where: { id: playerId },
      select: { characterLevel: true, attributes: true },
    }),
    getEquipmentStats(playerId),
    getMainHandAttackSkill(playerId),
    getActiveTemplate(playerId),
    unlockedActionsPromise,
    getSkillLevels(playerId, ['melee', 'ranged', 'evasion', 'magic'] as SkillType[]),
    getGameNumbers(),
  ]);

  const attributes = normalizePlayerAttributes(player.attributes);
  const meleeLevel = levels.melee;
  const rangedLevel = levels.ranged;
  const evasionLevel = levels.evasion;
  const magicLevel = levels.magic;

  const attackStyle: AttackStyle = weaponRequiredSkill ?? 'melee';
  const skillLevel = attackStyle === 'ranged' ? rangedLevel
    : attackStyle === 'magic' ? magicLevel
    : meleeLevel;

  const maxHp = calculateMaxHp({
    characterLevel: player.characterLevel,
    vitalityLevel: attributes.vitality,
    equipmentHealthBonus: equipStats.health,
  }, numbers);

  const staminaInput = { meleeLevel, rangedLevel, evasionLevel, spirit: attributes.spirit };
  const manaInput = { magicLevel, spirit: attributes.spirit };

  let currentHp = maxHp;
  let stamina: number;
  let maxStamina: number;
  let mana: number;
  let maxMana: number;

  if (useCurrentResources) {
    const [hpState, resources] = await Promise.all([
      getHpState(playerId),
      getResourceState(playerId),
    ]);
    currentHp = hpState.currentHp;
    stamina = resources.stamina.current;
    maxStamina = resources.stamina.max;
    mana = resources.mana.current;
    maxMana = resources.mana.max;
  } else {
    maxStamina = calculateMaxStamina(staminaInput, numbers);
    stamina = maxStamina;
    maxMana = calculateMaxMana(manaInput, numbers);
    mana = maxMana;
  }

  const stats = buildPlayerCombatStats(
    currentHp, maxHp,
    { attackStyle, skillLevel, attributes },
    equipStats,
    numbers,
  );

  // No guildDamageMultiplier in PvP — intentionally omitted for competitive balance
  const perActionScaling = await buildPerActionScaling(playerId, {
    equipmentStats: equipStats,
    attributes,
    weaponRequiredSkill,
    skillLevels: { melee: meleeLevel, ranged: rangedLevel, magic: magicLevel },
  });

  return buildPlayerTemplateCombatant({
    playerId,
    username,
    playerStats: stats,
    template,
    stamina,
    maxStamina,
    staminaRegenPerRound: calculateStaminaRegenPerRound(staminaInput, numbers),
    mana,
    maxMana,
    manaRegenPerRound: calculateManaRegenPerRound(manaInput, numbers),
    unlockedActions,
    perActionScaling,
  });
}
