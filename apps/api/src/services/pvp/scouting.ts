import { TALENT_TREE_DEFINITIONS } from '@pocketrealm/shared/constants/talentTreeDefinitions';
import { BASE_ACTION_DEFINITIONS } from '@pocketrealm/shared/constants/combatActionDefinitions';
import { prisma } from '@pocketrealm/database';
import {
  calculateMaxMana, calculateMaxStamina, } from '@pocketrealm/game-engine';
import type { ActionDefinition } from '@pocketrealm/shared';
import { AppError } from '../../middleware/errorHandler';
import { getEquipmentStats } from '../equipmentService';
import { getGameNumbers } from '../gameNumbersService';
import { getHpState } from '../hpService';
import { getSkillPoints } from '../skillPointService';
import { getActiveTemplate } from '../combatTemplateService';
import { normalizePlayerAttributes } from '../attributesService';
import { spendPlayerTurnsTx } from '../turnBankService';

async function calculatePowerRating(playerId: string): Promise<number> {
  const [equipStats, player, combatSkills] = await Promise.all([
    getEquipmentStats(playerId),
    prisma.player.findUnique({
      where: { id: playerId },
      select: { attributes: true },
    }),
    prisma.playerSkill.findMany({
      where: { playerId, skillType: { in: ['melee', 'ranged', 'magic'] } },
      select: { level: true },
    }),
  ]);

  // Gear for every fighting style has all three powers, but an attack uses only one of them
  const statTotal = Math.max(equipStats.attack, equipStats.rangedPower, equipStats.magicPower)
    + equipStats.armor
    + equipStats.magicDefence
    + equipStats.health
    + equipStats.dodge
    + equipStats.accuracy;

  const attrTotal = Object.values(normalizePlayerAttributes(player?.attributes)).reduce((sum, points) => sum + points, 0);
  const skillTotal = combatSkills.reduce((sum, skill) => sum + skill.level, 0);
  return statTotal + attrTotal + skillTotal;
}

function computeTemplateCategoryBreakdown(
  template: Array<{ actionId: string }>,
  actionDefs: Record<string, ActionDefinition>,
): { offensiveCount: number; defensiveCount: number; supportiveCount: number } {
  let offensiveCount = 0;
  let defensiveCount = 0;
  let supportiveCount = 0;

  for (const action of template) {
    const definition = actionDefs[action.actionId];
    if (!definition) {
      continue;
    }

    switch (definition.category) {
      case 'offensive':
        offensiveCount += 1;
        break;
      case 'defensive':
        defensiveCount += 1;
        break;
      case 'supportive':
        supportiveCount += 1;
        break;
    }
  }

  return { offensiveCount, defensiveCount, supportiveCount };
}

function computeTalentInvestment(allocations: Record<string, number>): Record<string, number> {
  const investment: Record<string, number> = { melee: 0, ranged: 0, magic: 0, survival: 0 };

  for (const nodeId of Object.keys(allocations)) {
    for (const [tree, nodes] of Object.entries(TALENT_TREE_DEFINITIONS)) {
      const node = nodes.find((candidate) => candidate.id === nodeId);
      if (node) {
        investment[tree] = Math.max(investment[tree], node.tier);
      }
    }
  }

  return investment;
}

export async function scoutOpponent(attackerId: string, targetId: string) {
  const hpState = await getHpState(attackerId);
  if (hpState.isRecovering) {
    throw new AppError(400, 'Cannot scout while recovering', 'IS_RECOVERING');
  }

  const attackerZone = await prisma.player.findUnique({
    where: { id: attackerId },
    select: { currentZone: { select: { zoneType: true } } },
  });
  if (attackerZone?.currentZone?.zoneType !== 'town') {
    throw new AppError(400, 'Must be in a town to scout', 'NOT_IN_TOWN');
  }

  const target = await prisma.player.findUnique({
    where: { id: targetId },
    select: {
      characterLevel: true,
      attributes: true,
    },
  });
  if (!target) {
    throw new AppError(404, 'Target player not found', 'NOT_FOUND');
  }

  const numbers = await getGameNumbers();
  await prisma.$transaction(async (tx) => {
    await spendPlayerTurnsTx(tx, attackerId, numbers['PVP_CONSTANTS.SCOUT_TURN_COST']);
  });

  const [targetEquipment, [targetPower, myPower], targetTemplate, targetSkills, skillPoints] = await Promise.all([
    prisma.playerEquipment.findMany({
      where: { playerId: targetId, itemId: { not: null } },
      include: { item: { include: { template: true } } },
    }),
    Promise.all([calculatePowerRating(targetId), calculatePowerRating(attackerId)]),
    getActiveTemplate(targetId),
    prisma.playerSkill.findMany({
      where: { playerId: targetId },
      select: { skillType: true, level: true },
    }),
    getSkillPoints(targetId),
  ]);

  const mainHand = targetEquipment.find((equipment) => equipment.slot === 'main_hand');
  const weaponSkill = mainHand?.item?.template?.requiredSkill as string | null;
  const attackStyle = weaponSkill === 'ranged'
    ? 'ranged'
    : weaponSkill === 'magic'
      ? 'magic'
      : 'melee';

  const chest = targetEquipment.find((equipment) => equipment.slot === 'chest');
  const weightClass = chest?.item?.template?.weightClass as string | null;
  const armorClass = weightClass ?? 'none';

  const targetSteps = targetTemplate.filter(({ isReaction }) => !isReaction);
  const categoryBreakdown = computeTemplateCategoryBreakdown(
    targetSteps,
    BASE_ACTION_DEFINITIONS,
  );

  const skillMap: Record<string, number> = {};
  for (const skill of targetSkills) {
    skillMap[skill.skillType] = skill.level;
  }

  const { spirit } = normalizePlayerAttributes(target.attributes);
  const maxStamina = calculateMaxStamina({
    meleeLevel: skillMap.melee ?? 1,
    rangedLevel: skillMap.ranged ?? 1,
    evasionLevel: skillMap.evasion ?? 1,
    spirit,
  }, numbers);
  const maxMana = calculateMaxMana({ magicLevel: skillMap.magic ?? 1, spirit }, numbers);
  const talentInvestment = computeTalentInvestment(skillPoints.allocations);

  await prisma.pvpScoutLog.create({
    data: { scouterId: attackerId, targetId },
  });

  return {
    combatLevel: target.characterLevel,
    attackStyle,
    armorClass,
    powerRating: targetPower,
    myPowerRating: myPower,
    templateInfo: {
      templateLength: targetSteps.length,
      ...categoryBreakdown,
      maxStamina,
      maxMana,
      talentInvestment,
    },
  };
}
