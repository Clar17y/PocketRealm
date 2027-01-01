import type {
  ActionDefinition,
  BossActiveEffect,
  RaidParticipant,
  RaidThreatEntry,
  ExpeditionMobState,
  HealingEntry,
  PlayerAttackEntry,
  CombatantStats,
} from '@pocketrealm/shared';
import { mobDisplayName } from '@pocketrealm/shared';
import type { CombatParticipantState } from './combatHelpers';
import { getEffectiveStatValue } from './combatHelpers';
import { addDamageThreat } from './threatSystem';
import {
  resolveHitCheck,
  guaranteedHitResult,
  calculateAvoidScore,
  calculateFinalDamage,
} from './damageCalculator';
import type { CombatMode } from '@pocketrealm/shared';

// Re-exported from raidRoundResolver — defined here to avoid circular imports
export interface RaidRoundRng {
  /** Returns a 0-1 float used as the hit roll against the computed hit probability. */
  rollHitChance: () => number;
  rollDamage: (min: number, max: number) => number;
  rollCrit: (chance: number) => boolean;
}

// AoE player actions — these target all surviving mobs instead of one
export const AOE_ACTION_IDS = new Set([
  'cleave', 'scatter_shot', 'volley', 'frost_nova', 'blizzard', 'whirlwind', 'meteor_strike',
]);

// --- Phase Transition ---

export function checkPhaseTransition(mob: ExpeditionMobState): void {
  if (!mob.phaseTemplates || mob.phaseTemplates.length === 0) return;
  for (const phase of mob.phaseTemplates) {
    if (mob.hp <= mob.maxHp * phase.hpThreshold && mob.actionTemplate !== phase.template) {
      mob.actionTemplate = phase.template;
      break;
    }
  }
}

export function actionLabel(actionId: string, defs: Record<string, ActionDefinition>): string {
  return defs[actionId]?.name ?? actionId.replace(/_/g, ' ');
}

function getActionEffectSourceScalingStat(def: ActionDefinition): Pick<BossActiveEffect, 'sourceScalingStat'> {
  const scalingStat = def.scalingStat ?? 'weapon';
  return scalingStat === 'weapon' ? {} : { sourceScalingStat: scalingStat };
}

/** Log lines of a heal: what the target got, and what a second member got from the splash. */
export function getHealingEntries(
  s: CombatParticipantState,
  def: ActionDefinition,
  playerActionDefs: Record<string, ActionDefinition>,
  getUsername: (id: string) => string,
): HealingEntry[] {
  const targetId = def.actionType === 'heal_ally' && s.healTargetPlayerId ? s.healTargetPlayerId : s.playerId;
  const label = actionLabel(s.actionId, playerActionDefs);
  const splashAmount = s.healSplash?.amount ?? 0;

  return [
    { actionLabel: label, amountHealed: s.healingDone - splashAmount, targetPlayerId: targetId },
    { actionLabel: `${label} (splash)`, amountHealed: splashAmount, targetPlayerId: s.healSplash?.targetPlayerId ?? targetId },
  ].filter(entry => entry.amountHealed > 0).map(entry => ({
    playerId: s.playerId,
    username: getUsername(s.playerId),
    ...entry,
    targetUsername: getUsername(entry.targetPlayerId),
  }));
}

// --- Shared offensive attack resolution ---

interface RaidMobState {
  id: string;
  hp: number;
  maxHp: number;
  stats: CombatantStats;
  activeEffects: BossActiveEffect[];
  name: string;
  prefix: string | null;
}

export interface OffensiveAttackContext {
  combatMode: CombatMode;
  roll: RaidRoundRng;
  mobState: RaidMobState[];
  playerActionDefs: Record<string, ActionDefinition>;
  getUsername: (id: string) => string;
  splashCascade?: boolean;
}

/**
 * Resolve a player's offensive attack against mobs. Handles target selection,
 * hit resolution, damage, debuff/DoT application, and log generation.
 * Used by both Step 4 (primary offensive) and Step 5c (potion fallback).
 */
export function resolvePlayerOffensive(
  p: RaidParticipant,
  s: CombatParticipantState & { hit: boolean; isCritical: boolean; targetMobId: string | null; damageDealt: number },
  def: ActionDefinition,
  threatTable: RaidThreatEntry[],
  ctx: OffensiveAttackContext,
): PlayerAttackEntry[] {
  const entries: PlayerAttackEntry[] = [];
  const aliveMobs = ctx.mobState.filter(m => m.hp > 0);
  if (aliveMobs.length === 0) return entries;

  const isAoe = AOE_ACTION_IDS.has(s.actionId);
  let targets: typeof aliveMobs;
  if (isAoe) {
    targets = aliveMobs;
  } else if (p.targetMobId) {
    const preferred = aliveMobs.find(m => m.id === p.targetMobId);
    targets = [preferred ?? aliveMobs.reduce((lowest, m) => m.hp < lowest.hp ? m : lowest)];
  } else {
    targets = [aliveMobs.reduce((lowest, m) => m.hp < lowest.hp ? m : lowest)];
  }

  s.targetMobId = isAoe ? null : targets[0].id;

  let totalDamageDealt = 0;
  const effectiveAccuracy = getEffectiveStatValue(p.stats.accuracy, p.activeEffects, 'accuracy');
  const hitScore = effectiveAccuracy + (def.accuracyModifier ?? 0);
  const isMagicAttack = def.damageType === 'magic' || p.stats.damageType === 'magic';
  const doubleHitChance = (p.setBonuses?.doubleHitPercent ?? 0) / 100 + (p.stats.doubleHitChance ?? 0);

  const getDefence = (mob: RaidMobState) => isMagicAttack
    ? getEffectiveStatValue(mob.stats.magicDefence, mob.activeEffects, 'magicDefence')
    : getEffectiveStatValue(mob.stats.defence, mob.activeEffects, 'defence');

  const landHit = (mob: RaidMobState, defence: number) => {
    s.hit = true;
    const damageRoll = ctx.roll.rollDamage(p.stats.damageMin, p.stats.damageMax);
    const scaledDmg = Math.floor(damageRoll * (def.damageMultiplier ?? 1.0));
    const crit = ctx.roll.rollCrit(p.stats.critChance ?? 0);
    if (crit) s.isCritical = true;

    const { damage } = calculateFinalDamage(scaledDmg, defence, crit, p.stats.critDamage ?? 0);
    mob.hp = Math.max(0, mob.hp - damage);
    totalDamageDealt += damage;
    return { crit, damageRoll, totalDamage: damage };
  };

  const applyHitEffect = (mob: RaidMobState, damage: number) => {
    if (!def.effect?.isDebuff || mob.hp <= 0) return;
    const dotFlat = def.effect.damagePerRound ?? 0;
    const dotPct = def.effect.damagePerRoundPercent ?? 0;
    const resolvedDot = dotFlat + Math.floor((dotPct / 100) * damage);
    mob.activeEffects.push({
      name: def.effect.name,
      stat: def.effect.stat,
      modifier: def.effect.modifier,
      roundsRemaining: def.effect.duration,
      ...(resolvedDot > 0 ? {
        damagePerRound: resolvedDot,
        dotDamageType: def.effect.dotDamageType,
        ...getActionEffectSourceScalingStat(def),
      } : {}),
    });
  };

  for (const target of targets) {
    const avoidScore = calculateAvoidScore(target.stats);
    const hitResolution = def.alwaysHits
      ? guaranteedHitResult(hitScore, avoidScore)
      : resolveHitCheck({
          combatMode: ctx.combatMode,
          hitScore,
          avoidScore,
          hitRollValue: ctx.roll.rollHitChance(),
        });

    const hits = hitResolution.didHit;
    const attack = {
      entryType: 'attack' as const,
      playerId: p.playerId,
      username: ctx.getUsername(p.playerId),
      actionId: s.actionId,
      actionLabel: actionLabel(s.actionId, ctx.playerActionDefs),
      targetMobId: target.id,
      targetMobName: mobDisplayName(target),
    };
    const baseEntry = {
      ...attack,
      hitChance: hitResolution.hitChance,
      hitRollValue: hitResolution.hitRollValue,
      attackerHitScore: hitResolution.hitScore,
      defenderAvoidScore: hitResolution.avoidScore,
      staminaCost: def.cost.stamina,
      manaCost: def.cost.mana,
    };

    if (!hits) {
      if (def.effect?.alwaysApplies && def.effect.isDebuff && target.hp > 0) {
        target.activeEffects.push({
          name: def.effect.name,
          stat: def.effect.stat,
          modifier: def.effect.modifier,
          roundsRemaining: def.effect.duration,
        });
      }

      // Splash hit cascade: on miss, try other alive mobs in order
      if (ctx.splashCascade && !isAoe) {
        const otherMobs = aliveMobs.filter(m => m.id !== target.id && m.hp > 0);
        const cascadeAttempts: import('@pocketrealm/shared').SplashCascadeAttempt[] = [];
        let cascadeHit: ReturnType<typeof landHit> | undefined;
        for (const candidateMob of otherMobs) {
          const cascadeAvoid = calculateAvoidScore(candidateMob.stats);
          const cascadeResult = def.alwaysHits
            ? guaranteedHitResult(hitScore, cascadeAvoid)
            : resolveHitCheck({
                combatMode: ctx.combatMode,
                hitScore,
                avoidScore: cascadeAvoid,
                hitRollValue: ctx.roll.rollHitChance(),
              });
          if (cascadeResult.didHit) {
            cascadeHit = landHit(candidateMob, getDefence(candidateMob));
            applyHitEffect(candidateMob, cascadeHit.totalDamage);
            cascadeAttempts.push({
              targetMobId: candidateMob.id,
              targetMobName: mobDisplayName(candidateMob),
              hitChance: cascadeResult.hitChance,
              hitRollValue: cascadeResult.hitRollValue,
              attackerHitScore: cascadeResult.hitScore,
              defenderAvoidScore: cascadeAvoid,
              hit: true,
              ...cascadeHit,
            });
            break;
          } else {
            cascadeAttempts.push({
              targetMobId: candidateMob.id,
              targetMobName: mobDisplayName(candidateMob),
              hitChance: cascadeResult.hitChance,
              hitRollValue: cascadeResult.hitRollValue,
              attackerHitScore: cascadeResult.hitScore,
              defenderAvoidScore: cascadeAvoid,
              hit: false,
            });
          }
        }
        // Log entry shows original miss + cascade chain
        entries.push({
          ...baseEntry,
          hit: !!cascadeHit,
          crit: false,
          ...cascadeHit,
          splashCascade: cascadeAttempts,
        });
        continue;
      }

      entries.push({ ...baseEntry, hit: false, crit: false });
      continue;
    }

    const defence = getDefence(target);
    const firstHit = landHit(target, defence);
    applyHitEffect(target, firstHit.totalDamage);
    entries.push({ ...baseEntry, hit: true, ...firstHit });

    // Speed and the Sharpshooter set: against the same defence, without a hit roll, an effect or a cost
    if (doubleHitChance > 0 && target.hp > 0 && ctx.roll.rollHitChance() < doubleHitChance) {
      entries.push({
        ...attack,
        actionLabel: `${attack.actionLabel} (double hit)`,
        staminaCost: 0,
        manaCost: 0,
        hit: true,
        ...landHit(target, defence),
      });
    }
  }

  s.damageDealt = totalDamageDealt;
  if (totalDamageDealt > 0) {
    addDamageThreat(threatTable, s.playerId, totalDamageDealt);
  }

  return entries;
}
