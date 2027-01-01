import { BASE_ACTION_DEFINITIONS } from '@pocketrealm/shared/constants/combatActionDefinitions';
import type {
  ActionDefinition,
  Aim,
  CombatTemplateSlotData,
  ActiveEffect,
  CombatActor,
  ExhaustedActionReason,
} from '@pocketrealm/shared';
import { COMBAT_ACTION_CONSTANTS } from '@pocketrealm/shared';
import { evaluateCondition } from './conditionEvaluator';
import type { EnemyView } from './enemyView';
import type { ForcedActionReason } from './templateCombatTypes';

// --- Result Types ---

export interface ResolvedAction {
  action: ActionDefinition;
  wasExhausted: boolean;
  intendedActionId?: string;
  intendedAction?: ActionDefinition;
  exhaustedReason?: ExhaustedActionReason;
  forcedActionReason?: ForcedActionReason;
  /** Whom the action hits, if it is an attack on one enemy */
  aim?: Aim;
  /**
   * What to do if the action turns out to be impossible, such as a potion when there is none left: the other branch of
   * the step (else when condition matched, then when it didn't), or what the template does without the reaction
   */
  alternateAction?: ActionDefinition;
  alternateAim?: Aim;
}

export interface RoundInteraction {
  attackerAction: ResolvedAction;
  defenderAction: ResolvedAction;
  attackerDamageMultiplier: number;
  defenderDamageMultiplier: number;
  attackerHitOverride: 'guaranteed_miss' | 'guaranteed_hit' | 'normal';
  defenderHitOverride: 'guaranteed_miss' | 'guaranteed_hit' | 'normal';
  attackerDamageReduction: number;
  defenderDamageReduction: number;
}

// --- Helpers ---

export const DEFEND_FALLBACK: ActionDefinition = BASE_ACTION_DEFINITIONS['defend'];

const LOST_MOVE: ActionDefinition = {
  id: 'staggered',
  name: 'Staggered',
  description: 'Loses this move.',
  actionType: 'defend',
  category: 'defensive',
  cost: { stamina: 0, mana: 0 },
};

export function canAfford(
  action: ActionDefinition,
  currentStamina: number,
  currentMana: number,
): boolean {
  // Stamina potions are the one stamina-cost action that must be usable when exhausted.
  const hasRequiredStamina = action.potionType === 'stamina'
    || currentStamina >= action.cost.stamina;
  return (
    hasRequiredStamina && currentMana >= action.cost.mana
  );
}

function getExhaustedReason(
  action: ActionDefinition | undefined,
  currentStamina: number,
  currentMana: number,
): ExhaustedActionReason {
  if (!action) return 'invalid_action';

  const lacksStamina = currentStamina < action.cost.stamina;
  const lacksMana = currentMana < action.cost.mana;

  if (lacksStamina && lacksMana) return 'stamina_and_mana';
  if (lacksStamina) return 'stamina';
  if (lacksMana) return 'mana';
  return 'invalid_action';
}

/** Why a fighter can't choose its move this round, if that is so. */
export function getForcedActionReason(activeEffects: ActiveEffect[], actorKey: CombatActor): ForcedActionReason | undefined {
  const hasEffect = (reason: ForcedActionReason) => activeEffects.some(
    (effect) => effect.target === actorKey
      && effect.stat === reason
      && effect.remainingRounds > 0,
  );
  if (hasEffect('staggered')) return 'staggered';
  return hasEffect('pinned') ? 'pinned' : undefined;
}

// --- Public API ---

/**
 * Pick the action for a given round from the template: the first reaction
 * that applies and is affordable, or else the step of this round. A step
 * falls back to Defend (wasExhausted = true) when the combatant cannot
 * afford its action or the action ID is unrecognised.
 */
export function resolveAction(
  slots: readonly Omit<CombatTemplateSlotData, 'id'>[],
  roundNumber: number,
  currentHp: number,
  maxHp: number,
  currentStamina: number,
  maxStamina: number,
  currentMana: number,
  maxMana: number,
  activeEffects: ActiveEffect[],
  actorKey: CombatActor,
  actionDefinitions: Record<string, ActionDefinition> = BASE_ACTION_DEFINITIONS,
  view?: EnemyView,
): ResolvedAction {
  const isConditionMet = ({ condition, aim }: Omit<CombatTemplateSlotData, 'id'>) => evaluateCondition(
    condition, currentHp, maxHp, currentStamina, maxStamina, currentMana, maxMana, activeEffects, actorKey, view, aim,
  );

  const steps = slots.filter(({ isReaction }) => !isReaction);
  const slot = steps[(roundNumber - 1) % steps.length];
  const conditionMet = isConditionMet(slot);

  const actionId = conditionMet && slot.thenActionId ? slot.thenActionId : slot.actionId;
  const definition = actionDefinitions[actionId];

  const forcedActionReason = getForcedActionReason(activeEffects, actorKey);
  if (forcedActionReason) {
    return {
      action: forcedActionReason === 'pinned' ? DEFEND_FALLBACK : LOST_MOVE,
      wasExhausted: false,
      intendedActionId: actionId,
      intendedAction: definition,
      forcedActionReason,
    };
  }

  // Resolve the other branch's action (for potion fallback in engine)
  const altId = slot.condition && slot.thenActionId
    ? (conditionMet ? slot.actionId : slot.thenActionId)
    : undefined;
  const altDef = altId ? actionDefinitions[altId] : undefined;
  const alternateAction = altDef && canAfford(altDef, currentStamina, currentMana) ? altDef : undefined;

  const step: ResolvedAction = !definition || !canAfford(definition, currentStamina, currentMana)
    ? {
      action: DEFEND_FALLBACK,
      wasExhausted: true,
      intendedActionId: actionId,
      intendedAction: definition,
      exhaustedReason: getExhaustedReason(definition, currentStamina, currentMana),
    }
    : {
      action: definition,
      wasExhausted: false,
      intendedActionId: actionId,
      intendedAction: definition,
      aim: slot.aim,
      alternateAction,
      alternateAim: slot.aim,
    };

  // From the last reaction to the first, so that each of them knows what happens without it
  return slots.filter(({ isReaction }) => isReaction).reduceRight((otherwise, reaction) => {
    const action = actionDefinitions[reaction.actionId];
    if (!action || !canAfford(action, currentStamina, currentMana) || !isConditionMet(reaction)) return otherwise;
    // If there is no potion to drink, another one is no way out
    const wayOut = otherwise.action.potionType
      ? { action: otherwise.alternateAction, aim: otherwise.alternateAim }
      : otherwise;
    return {
      action,
      wasExhausted: false,
      intendedActionId: reaction.actionId,
      intendedAction: action,
      aim: reaction.aim,
      alternateAction: wayOut.action,
      alternateAim: wayOut.aim,
    };
  }, step);
}

/**
 * Resolve the RPS interaction between two combatants' chosen actions.
 *
 * Rules applied symmetrically for each side:
 *  - Counter (avoidsPhysical) vs physical offensive → attacker guaranteed miss
 *  - Ward (resistsMagic) vs magic damage → attacker guaranteed miss
 *  - Attacking a channeling target → attacker gets CHANNELING_BONUS_DAMAGE multiplier
 *  - Defend (damageReductionPercent) → defender gets damage reduction
 */
export function resolveInteraction(
  combatantAAction: ResolvedAction,
  combatantBAction: ResolvedAction,
): RoundInteraction {
  const result: RoundInteraction = {
    attackerAction: combatantAAction,
    defenderAction: combatantBAction,
    attackerDamageMultiplier: 1.0,
    defenderDamageMultiplier: 1.0,
    attackerHitOverride: 'normal',
    defenderHitOverride: 'normal',
    attackerDamageReduction: 0,
    defenderDamageReduction: 0,
  };

  const a = combatantAAction.action;
  const b = combatantBAction.action;

  // --- B's defences against A ---

  // Counter: avoids physical offensive actions
  if (
    b.avoidsPhysical &&
    a.category === 'offensive' &&
    a.damageType !== 'magic'
  ) {
    result.attackerHitOverride = 'guaranteed_miss';
  }

  // Ward: resists magic damage
  if (b.resistsMagic && a.damageType === 'magic') {
    result.attackerHitOverride = 'guaranteed_miss';
  }

  // Defend: flat damage reduction
  if (b.damageReductionPercent) {
    result.defenderDamageReduction = b.damageReductionPercent;
  }

  // --- A's defences against B ---

  if (
    a.avoidsPhysical &&
    b.category === 'offensive' &&
    b.damageType !== 'magic'
  ) {
    result.defenderHitOverride = 'guaranteed_miss';
  }

  if (a.resistsMagic && b.damageType === 'magic') {
    result.defenderHitOverride = 'guaranteed_miss';
  }

  if (a.damageReductionPercent) {
    result.attackerDamageReduction = a.damageReductionPercent;
  }

  // --- Channeling vulnerability ---

  // B is channeling and A is offensive → A gets bonus damage
  if (b.isChanneling && a.category === 'offensive') {
    result.attackerDamageMultiplier =
      COMBAT_ACTION_CONSTANTS.CHANNELING_BONUS_DAMAGE;
  }

  // A is channeling and B is offensive → B gets bonus damage
  if (a.isChanneling && b.category === 'offensive') {
    result.defenderDamageMultiplier =
      COMBAT_ACTION_CONSTANTS.CHANNELING_BONUS_DAMAGE;
  }

  return result;
}
