import { getActionDefinition } from '@pocketrealm/shared/constants/combatActionDefinitions';
/**
 * Maps template combat engine log entries (combatant-indexed fields) to
 * the frontend response shape (actor-relative fields).
 *
 * Engine produces: combatantAAction, combatantAStaminaAfter, combatantBManaAfter, etc.
 * Frontend expects: actionName, staminaAfter, manaAfter, staminaCost, manaCost, etc.
 */
interface TemplateCombatFields {
  actor?: string;
  combatantAAction?: string;
  combatantBAction?: string;
  combatantAStaminaAfter?: number;
  combatantBStaminaAfter?: number;
  combatantAManaAfter?: number;
  combatantBManaAfter?: number;
  actionName?: string;
  wasExhausted?: boolean;
  interactionResult?: string;
  doubleHit?: true;
}

export interface MappedCombatFields {
  actionId?: string;
  actionName?: string;
  staminaAfter?: number;
  manaAfter?: number;
  staminaCost?: number;
  manaCost?: number;
  wasExhausted?: boolean;
  interactionResult?: string;
}

export function mapTemplateCombatLog<T extends TemplateCombatFields>(log: T[]): (T & MappedCombatFields)[] {
  return log.map(entry => {
    if (!entry.combatantAAction && !entry.combatantBAction) return { ...entry };

    const isA = entry.actor === 'combatantA';
    const actionId = isA ? entry.combatantAAction : entry.combatantBAction;
    const actionDef = actionId ? getActionDefinition(actionId) : undefined;
    // The moves of monsters are not among the shared definitions
    const actionName = entry.actionName ?? actionDef?.name;
    const cost = entry.doubleHit ? undefined : actionDef?.cost;

    return {
      ...entry,
      actionId: actionId ?? undefined,
      actionName: actionName && entry.doubleHit ? `${actionName} (double hit)` : actionName,
      staminaAfter: isA ? entry.combatantAStaminaAfter : entry.combatantBStaminaAfter,
      manaAfter: isA ? entry.combatantAManaAfter : entry.combatantBManaAfter,
      staminaCost: cost?.stamina,
      manaCost: cost?.mana,
      wasExhausted: entry.wasExhausted ?? undefined,
      interactionResult: entry.interactionResult ?? undefined,
    };
  });
}
