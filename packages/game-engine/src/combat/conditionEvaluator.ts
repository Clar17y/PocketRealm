import type {
  ActiveEffect, Aim, CombatActor, ConditionResourceType, ReactionConditionType, SlotCondition,
} from '@pocketrealm/shared';
import { pickTarget, type EnemyView } from './enemyView';
import { isStatDebuff, isMagicDot } from './templateCombatEngine';

const NOTHING_IN_SIGHT: EnemyView = { enemies: [], announcements: [] };

function getResourcePercent(
  resource: ConditionResourceType,
  hp: number, maxHp: number,
  stamina: number, maxStamina: number,
  mana: number, maxMana: number,
): number {
  switch (resource) {
    case 'hp': return maxHp > 0 ? (hp / maxHp) * 100 : 0;
    case 'stamina': return maxStamina > 0 ? (stamina / maxStamina) * 100 : 0;
    case 'mana': return maxMana > 0 ? (mana / maxMana) * 100 : 0;
  }
}

export function evaluateCondition(
  condition: SlotCondition<ReactionConditionType> | undefined,
  hp: number, maxHp: number,
  stamina: number, maxStamina: number,
  mana: number, maxMana: number,
  activeEffects: ActiveEffect[],
  actorKey: CombatActor,
  view: EnemyView = NOTHING_IN_SIGHT,
  aim?: Aim,
): boolean {
  if (!condition) return false;

  switch (condition.type) {
    case 'resource_below': {
      const pct = getResourcePercent(condition.resource!, hp, maxHp, stamina, maxStamina, mana, maxMana);
      return pct < condition.threshold!;
    }
    case 'resource_above': {
      const pct = getResourcePercent(condition.resource!, hp, maxHp, stamina, maxStamina, mana, maxMana);
      return pct > condition.threshold!;
    }
    case 'has_buff':
      return activeEffects.some(e => e.target === actorKey && e.name === condition.effectName && e.modifier > 0);
    case 'has_debuff':
      return activeEffects.some(e => e.target === actorKey && e.name === condition.effectName);
    case 'no_buff':
      return !activeEffects.some(e => e.target === actorKey && e.name === condition.effectName && e.modifier > 0);
    case 'no_debuff':
      return !activeEffects.some(e => e.target === actorKey && e.name === condition.effectName);
    case 'any_debuff':
      return activeEffects.some(e => isStatDebuff(e, actorKey) || isMagicDot(e, actorKey));
    case 'any_magic_dot':
      return activeEffects.some(e => isMagicDot(e, actorKey));
    case 'physical_announced':
    case 'magic_announced': {
      const damageType = condition.type === 'magic_announced' ? 'magic' : 'physical';
      const damages = view.announcements
        .flatMap(attack => attack.damageType === damageType ? attack.expectedDamage ?? [] : []);
      const total = damages.reduce((sum, damage) => sum + damage, 0);
      return damages.length > 0 && total >= (maxHp * condition.threshold!) / 100;
    }
    case 'enemies_at_least':
      return view.enemies.length >= condition.threshold!;
    case 'target_hp_below': {
      const target = pickTarget(view, aim);
      return target !== undefined && (target.hp / target.maxHp) * 100 < condition.threshold!;
    }
  }
}
