import { BASE_ACTION_DEFINITIONS } from '@pocketrealm/shared/constants/combatActionDefinitions';
import { describe, expect, it } from 'vitest';
import type { ActionDefinition, ActiveEffect, Aim, CombatTemplateSlotData } from '@pocketrealm/shared';
import { COMBAT_ACTION_CONSTANTS } from '@pocketrealm/shared';
import {
  resolveAction,
  resolveInteraction,
  type ResolvedAction,
} from './actionResolver';

// --- Helpers ---

function slotsOf(...actionIds: string[]): CombatTemplateSlotData[] {
  return actionIds.map((id, i) => ({ id: `slot-${i}`, sortOrder: i, actionId: id }));
}

function resolved(actionId: string, wasExhausted = false): ResolvedAction {
  return {
    action: BASE_ACTION_DEFINITIONS[actionId],
    wasExhausted,
  };
}

// A magic-damage spell action for testing Ward and Counter interactions
const damageSpell: ActionDefinition = {
  id: 'damage_spell',
  name: 'Fireball',
  description: 'A magic damage spell.',
  actionType: 'damage_spell',
  category: 'offensive',
  cost: { stamina: 15, mana: 30 },
  damageMultiplier: 1.2,
  damageType: 'magic',
};

const customDefs: Record<string, ActionDefinition> = {
  ...BASE_ACTION_DEFINITIONS,
  damage_spell: damageSpell,
};

// A supportive channeling action for testing bonus damage vs channeling
const buffAction: ActionDefinition = {
  id: 'buff',
  name: 'Battle Cry',
  description: 'Buff yourself. Channeling.',
  actionType: 'buff',
  category: 'supportive',
  cost: { stamina: 10, mana: 0 },
  isChanneling: true,
};

const customDefsWithBuff: Record<string, ActionDefinition> = {
  ...customDefs,
  buff: buffAction,
};

// ---------------------------------------------------------------------------
// resolveAction
// ---------------------------------------------------------------------------

describe('resolveAction', () => {
  it('returns the correct action from slots by round number', () => {
    const slots = slotsOf('light_attack', 'normal_attack', 'heavy_attack');

    const r1 = resolveAction(slots, 1, 100, 100, 100, 100, 100, 100, [], 'combatantA');
    expect(r1.action.id).toBe('light_attack');
    expect(r1.wasExhausted).toBe(false);

    const r2 = resolveAction(slots, 2, 100, 100, 100, 100, 100, 100, [], 'combatantA');
    expect(r2.action.id).toBe('normal_attack');

    const r3 = resolveAction(slots, 3, 100, 100, 100, 100, 100, 100, [], 'combatantA');
    expect(r3.action.id).toBe('heavy_attack');
  });

  it('loops slots correctly (round 7 with 3-slot template wraps to index 0)', () => {
    const slots = slotsOf('light_attack', 'normal_attack', 'heavy_attack');
    // round 7 → (7-1) % 3 = 0 → light_attack
    const result = resolveAction(slots, 7, 100, 100, 100, 100, 100, 100, [], 'combatantA');
    expect(result.action.id).toBe('light_attack');
  });

  it('loops to correct indices on various rounds', () => {
    const slots = slotsOf('light_attack', 'defend', 'counter');
    // round 4 → index 0
    expect(resolveAction(slots, 4, 100, 100, 100, 100, 100, 100, [], 'combatantA').action.id).toBe('light_attack');
    // round 5 → index 1
    expect(resolveAction(slots, 5, 100, 100, 100, 100, 100, 100, [], 'combatantA').action.id).toBe('defend');
    // round 6 → index 2
    expect(resolveAction(slots, 6, 100, 100, 100, 100, 100, 100, [], 'combatantA').action.id).toBe('counter');
  });

  it('falls back to Defend when stamina insufficient', () => {
    // heavy_attack costs 40 stamina
    const slots = slotsOf('heavy_attack');
    const result = resolveAction(slots, 1, 100, 100, 10, 100, 100, 100, [], 'combatantA');
    expect(result.action.id).toBe('defend');
    expect(result.wasExhausted).toBe(true);
  });

  it('falls back to Defend when mana insufficient', () => {
    // ward costs mana
    const slots = slotsOf('ward');
    const result = resolveAction(slots, 1, 100, 100, 100, 100, 0, 100, [], 'combatantA');
    expect(result.action.id).toBe('defend');
    expect(result.wasExhausted).toBe(true);
  });

  it('falls back to Defend when both stamina and mana insufficient', () => {
    const slots = slotsOf('damage_spell');
    const result = resolveAction(slots, 1, 100, 100, 0, 100, 0, 100, [], 'combatantA', customDefs);
    expect(result.action.id).toBe('defend');
    expect(result.wasExhausted).toBe(true);
  });

  it('falls back to Defend when action ID not found', () => {
    const slots = slotsOf('nonexistent_action');
    const result = resolveAction(slots, 1, 100, 100, 100, 100, 100, 100, [], 'combatantA');
    expect(result.action.id).toBe('defend');
    expect(result.wasExhausted).toBe(true);
  });

  it('Defend is always affordable (0 cost)', () => {
    const slots = slotsOf('defend');
    const result = resolveAction(slots, 1, 100, 100, 0, 100, 0, 100, [], 'combatantA');
    expect(result.action.id).toBe('defend');
    expect(result.wasExhausted).toBe(false);
  });

  it('uses custom action definitions when provided', () => {
    const slots = slotsOf('damage_spell');
    const result = resolveAction(slots, 1, 100, 100, 100, 100, 100, 100, [], 'combatantA', customDefs);
    expect(result.action.id).toBe('damage_spell');
    expect(result.wasExhausted).toBe(false);
  });

  it('falls back to defend when action ID is not in provided definitions', () => {
    const sparseCustom: Record<string, ActionDefinition> = {
      damage_spell: damageSpell,
    };
    const slots = slotsOf('light_attack');
    const result = resolveAction(slots, 1, 100, 100, 100, 100, 100, 100, [], 'combatantA', sparseCustom);
    expect(result.action.id).toBe('defend');
    expect(result.wasExhausted).toBe(true);
  });

  it('exactly at cost boundary is affordable', () => {
    // normal_attack costs 20 stamina, 0 mana
    const slots = slotsOf('normal_attack');
    const result = resolveAction(
      slots,
      1,
      100, 100,
      COMBAT_ACTION_CONSTANTS.NORMAL_ATTACK_STAMINA, 100,
      0, 100,
      [], 'combatantA',
    );
    expect(result.action.id).toBe('normal_attack');
    expect(result.wasExhausted).toBe(false);
  });

  it('one stamina short of cost falls back', () => {
    const slots = slotsOf('normal_attack');
    const result = resolveAction(
      slots,
      1,
      100, 100,
      COMBAT_ACTION_CONSTANTS.NORMAL_ATTACK_STAMINA - 1, 100,
      0, 100,
      [], 'combatantA',
    );
    expect(result.action.id).toBe('defend');
    expect(result.wasExhausted).toBe(true);
  });

  it('allows stamina potions when current stamina is below the potion cost', () => {
    const slots = slotsOf('use_stamina_potion');
    const result = resolveAction(
      slots,
      1,
      100, 100,
      0, 100,
      0, 100,
      [], 'combatantA',
    );
    expect(result.action.id).toBe('use_stamina_potion');
    expect(result.wasExhausted).toBe(false);
  });

  // --- Conditional slot tests ---

  it('uses thenActionId when condition is met', () => {
    const slots: CombatTemplateSlotData[] = [{
      id: 's1', sortOrder: 0, actionId: 'normal_attack',
      condition: { type: 'resource_below', resource: 'hp', threshold: 50 },
      thenActionId: 'defend',
    }];
    // HP 30/100 = 30% < 50% → condition true → defend
    const result = resolveAction(slots, 1, 30, 100, 100, 100, 100, 100, [], 'combatantA');
    expect(result.action.id).toBe('defend');
  });

  it('uses actionId (else) when condition is NOT met', () => {
    const slots: CombatTemplateSlotData[] = [{
      id: 's1', sortOrder: 0, actionId: 'normal_attack',
      condition: { type: 'resource_below', resource: 'hp', threshold: 50 },
      thenActionId: 'defend',
    }];
    // HP 80/100 = 80% → not below 50% → normal_attack
    const result = resolveAction(slots, 1, 80, 100, 100, 100, 100, 100, [], 'combatantA');
    expect(result.action.id).toBe('normal_attack');
  });

  it('unconditional slot (no condition) always uses actionId', () => {
    const slots = slotsOf('heavy_attack');
    const result = resolveAction(slots, 1, 100, 100, 100, 100, 100, 100, [], 'combatantA');
    expect(result.action.id).toBe('heavy_attack');
  });

  it('falls back to Defend when conditional action is unaffordable', () => {
    const slots: CombatTemplateSlotData[] = [{
      id: 's1', sortOrder: 0, actionId: 'normal_attack',
      condition: { type: 'resource_below', resource: 'hp', threshold: 50 },
      thenActionId: 'heavy_attack',
    }];
    // HP 20% → condition true → heavy_attack but only 10 stamina (needs 40)
    const result = resolveAction(slots, 1, 20, 100, 10, 100, 100, 100, [], 'combatantA');
    expect(result.action.id).toBe('defend');
    expect(result.wasExhausted).toBe(true);
  });

  it('provides alternateAction from the other branch of a conditional slot', () => {
    const slots: CombatTemplateSlotData[] = [{
      id: 's1', sortOrder: 0, actionId: 'normal_attack',
      condition: { type: 'resource_below', resource: 'hp', threshold: 50 },
      thenActionId: 'use_hp_potion',
    }];
    // HP 30% → condition true → use_hp_potion, alternate should be normal_attack
    const result = resolveAction(slots, 1, 30, 100, 100, 100, 100, 100, [], 'combatantA');
    expect(result.action.id).toBe('use_hp_potion');
    expect(result.alternateAction?.id).toBe('normal_attack');
  });

  it('alternateAction is undefined for unconditional slots', () => {
    const slots = slotsOf('normal_attack');
    const result = resolveAction(slots, 1, 100, 100, 100, 100, 100, 100, [], 'combatantA');
    expect(result.alternateAction).toBeUndefined();
  });

  it('alternateAction is undefined when other branch is unaffordable', () => {
    const slots: CombatTemplateSlotData[] = [{
      id: 's1', sortOrder: 0, actionId: 'heavy_attack',
      condition: { type: 'resource_below', resource: 'hp', threshold: 50 },
      thenActionId: 'use_hp_potion',
    }];
    // HP 30% → condition true → use_hp_potion, alternate would be heavy_attack but only 10 stamina
    const result = resolveAction(slots, 1, 30, 100, 10, 100, 100, 100, [], 'combatantA');
    expect(result.action.id).toBe('use_hp_potion');
    expect(result.alternateAction).toBeUndefined();
  });
});

describe('resolveAction with reactions', () => {
  const lowHp = { type: 'resource_below', resource: 'hp', threshold: 50 } as const;
  const lowMana = { type: 'resource_below', resource: 'mana', threshold: 50 } as const;
  const reaction = (actionId: string, condition: CombatTemplateSlotData['condition'], aim?: Aim): CombatTemplateSlotData => ({
    id: `reaction-${actionId}`, sortOrder: 0, actionId, condition, aim, isReaction: true,
  });
  const resolve = (slots: CombatTemplateSlotData[], { round = 1, hp = 100, stamina = 100, mana = 100, effects = [] as ActiveEffect[] } = {}) => (
    resolveAction(slots, round, hp, 100, stamina, 100, mana, 100, effects, 'combatantA')
  );

  it('does not count them as steps', () => {
    const slots = [reaction('defend', lowHp), ...slotsOf('light_attack', 'heavy_attack')];
    expect([1, 2, 3].map(round => resolve(slots, { round }).action.id)).toEqual(['light_attack', 'heavy_attack', 'light_attack']);
    expect(resolve(slots, { round: 2, hp: 40 }).action.id).toBe('defend');
  });

  it('takes the first one that applies and can be paid', () => {
    const slots = [reaction('counter', lowHp), reaction('defend', lowHp), ...slotsOf('normal_attack')];
    expect(resolve(slots, { hp: 40 }).action.id).toBe('counter');
    expect(resolve(slots, { hp: 40, stamina: 0 })).toMatchObject({ action: { id: 'defend' }, wasExhausted: false });
    expect(resolve([reaction('no_such_action', lowHp), ...slotsOf('normal_attack')], { hp: 40 }).action.id).toBe('normal_attack');
  });

  it('never acts without a condition', () => {
    expect(resolve([reaction('defend', undefined), ...slotsOf('normal_attack')]).action.id).toBe('normal_attack');
  });

  it('carries the aim of the reaction or of the step', () => {
    const slots = [reaction('light_attack', lowHp, 'strongest'), { ...slotsOf('normal_attack')[0], aim: 'announcing' as const }];
    expect(resolve(slots).aim).toBe('announcing');
    expect(resolve(slots, { hp: 40 }).aim).toBe('strongest');
  });

  it('can do nothing while pinned', () => {
    const pinned: ActiveEffect = { name: 'Pinned', target: 'combatantA', stat: 'pinned', modifier: 0, remainingRounds: 1 };
    expect(resolve([reaction('counter', lowHp), ...slotsOf('normal_attack')], { hp: 40, effects: [pinned] }))
      .toMatchObject({ action: { id: 'defend' }, forcedActionReason: 'pinned' });
  });

  describe('if the reaction is a potion, its alternate', () => {
    const alternateOf = (slots: CombatTemplateSlotData[], state = { hp: 40 }) => {
      const { action, alternateAction } = resolve(slots, state);
      return [action.id, alternateAction?.id];
    };

    it('is the next reaction that applies', () => {
      const slots = [reaction('use_hp_potion', lowHp), reaction('counter', lowHp), ...slotsOf('normal_attack')];
      expect(alternateOf(slots)).toEqual(['use_hp_potion', 'counter']);
    });

    it('is the step when no other reaction applies', () => {
      const slots = [reaction('use_hp_potion', lowHp), reaction('counter', lowMana), ...slotsOf('normal_attack')];
      expect(alternateOf(slots)).toEqual(['use_hp_potion', 'normal_attack']);
    });

    it('is never another potion', () => {
      const potionStep: CombatTemplateSlotData = {
        id: 'step', sortOrder: 0, actionId: 'light_attack', condition: lowHp, thenActionId: 'use_mana_potion',
      };
      expect(alternateOf([reaction('use_hp_potion', lowHp), potionStep])).toEqual(['use_hp_potion', 'light_attack']);
      expect(alternateOf([reaction('use_hp_potion', lowHp), ...slotsOf('use_mana_potion')])).toEqual(['use_hp_potion', undefined]);
    });
  });
});

// ---------------------------------------------------------------------------
// resolveInteraction
// ---------------------------------------------------------------------------

describe('resolveInteraction', () => {
  it('Counter vs physical attack → attacker guaranteed miss', () => {
    const result = resolveInteraction(
      resolved('normal_attack'),
      resolved('counter'),
    );
    expect(result.attackerHitOverride).toBe('guaranteed_miss');
    // Defender (counter) does no offensive damage, so hit override stays normal
    expect(result.defenderHitOverride).toBe('normal');
  });

  it('Counter vs magic spell → counter wasted (normal hit for attacker)', () => {
    const magicAttacker: ResolvedAction = {
      action: damageSpell,
      wasExhausted: false,
    };
    const result = resolveInteraction(magicAttacker, resolved('counter'));
    // Counter only avoids physical; magic goes through
    expect(result.attackerHitOverride).toBe('normal');
  });

  it('Ward vs magic spell → attacker guaranteed miss', () => {
    const magicAttacker: ResolvedAction = {
      action: damageSpell,
      wasExhausted: false,
    };
    const result = resolveInteraction(magicAttacker, resolved('ward'));
    expect(result.attackerHitOverride).toBe('guaranteed_miss');
  });

  it('Ward vs physical attack → ward wasted (normal hit for attacker)', () => {
    const result = resolveInteraction(
      resolved('normal_attack'),
      resolved('ward'),
    );
    // Ward only resists magic; physical goes through
    expect(result.attackerHitOverride).toBe('normal');
  });

  it('Defend vs any → defender has damage reduction', () => {
    const result = resolveInteraction(
      resolved('normal_attack'),
      resolved('defend'),
    );
    expect(result.defenderDamageReduction).toBe(
      COMBAT_ACTION_CONSTANTS.DEFEND_DAMAGE_REDUCTION,
    );
    // Attacker hit is normal (defend doesn't avoid, just reduces)
    expect(result.attackerHitOverride).toBe('normal');
  });

  it('Attack vs channeling target → bonus damage multiplier', () => {
    // heavy_attack has isChanneling: true in base definitions
    const result = resolveInteraction(
      resolved('normal_attack'),
      resolved('heavy_attack'),
    );
    // B is channeling, A is offensive → A gets bonus
    expect(result.attackerDamageMultiplier).toBe(
      COMBAT_ACTION_CONSTANTS.CHANNELING_BONUS_DAMAGE,
    );
    // A is not channeling → B gets normal multiplier
    // But B (heavy_attack) is also offensive, so A being non-channeling means no bonus for B
    // heavy_attack IS channeling but we're checking A being normal_attack (not channeling)
    expect(result.defenderDamageMultiplier).toBe(1.0);
  });

  it('Buff/heal (channeling) hit by attack → bonus damage on the channeler', () => {
    const buffAttacked: ResolvedAction = {
      action: buffAction,
      wasExhausted: false,
    };
    const result = resolveInteraction(
      resolved('normal_attack'),
      buffAttacked,
    );
    // B is channeling and A is offensive → A gets bonus damage
    expect(result.attackerDamageMultiplier).toBe(
      COMBAT_ACTION_CONSTANTS.CHANNELING_BONUS_DAMAGE,
    );
  });

  it('two offensive actions → both normal', () => {
    const result = resolveInteraction(
      resolved('normal_attack'),
      resolved('light_attack'),
    );
    expect(result.attackerHitOverride).toBe('normal');
    expect(result.defenderHitOverride).toBe('normal');
    expect(result.attackerDamageMultiplier).toBe(1.0);
    expect(result.defenderDamageMultiplier).toBe(1.0);
    expect(result.attackerDamageReduction).toBe(0);
    expect(result.defenderDamageReduction).toBe(0);
  });

  it('both defending → both have damage reduction, both normal hit', () => {
    const result = resolveInteraction(
      resolved('defend'),
      resolved('defend'),
    );
    expect(result.attackerHitOverride).toBe('normal');
    expect(result.defenderHitOverride).toBe('normal');
    expect(result.attackerDamageReduction).toBe(
      COMBAT_ACTION_CONSTANTS.DEFEND_DAMAGE_REDUCTION,
    );
    expect(result.defenderDamageReduction).toBe(
      COMBAT_ACTION_CONSTANTS.DEFEND_DAMAGE_REDUCTION,
    );
  });

  it('channeling attacker vs offensive defender → attacker takes bonus damage', () => {
    // A is heavy_attack (channeling + offensive), B is normal_attack (offensive)
    const result = resolveInteraction(
      resolved('heavy_attack'),
      resolved('normal_attack'),
    );
    // A is channeling, B is offensive → B gets bonus damage multiplier
    expect(result.defenderDamageMultiplier).toBe(
      COMBAT_ACTION_CONSTANTS.CHANNELING_BONUS_DAMAGE,
    );
    // B is not channeling, A is offensive → A gets normal multiplier
    expect(result.attackerDamageMultiplier).toBe(1.0);
  });

  it('both channeling, both offensive → both get bonus damage', () => {
    // Both heavy_attack: channeling + offensive
    const result = resolveInteraction(
      resolved('heavy_attack'),
      resolved('heavy_attack'),
    );
    expect(result.attackerDamageMultiplier).toBe(
      COMBAT_ACTION_CONSTANTS.CHANNELING_BONUS_DAMAGE,
    );
    expect(result.defenderDamageMultiplier).toBe(
      COMBAT_ACTION_CONSTANTS.CHANNELING_BONUS_DAMAGE,
    );
  });

  it('counter vs counter → neither takes effect (both defensive, no offensive)', () => {
    const result = resolveInteraction(
      resolved('counter'),
      resolved('counter'),
    );
    // Neither is offensive, so avoidsPhysical has nothing to dodge
    expect(result.attackerHitOverride).toBe('normal');
    expect(result.defenderHitOverride).toBe('normal');
  });

  it('magic spell vs ward on attacker side → defender misses', () => {
    // A has ward (resistsMagic), B casts a magic spell
    const wardUser: ResolvedAction = resolved('ward');
    const magicCaster: ResolvedAction = {
      action: damageSpell,
      wasExhausted: false,
    };
    const result = resolveInteraction(wardUser, magicCaster);
    // A has resistsMagic, B has magic damageType → B's hit is guaranteed_miss
    expect(result.defenderHitOverride).toBe('guaranteed_miss');
  });

  it('exhausted action still resolves interaction normally', () => {
    const exhausted: ResolvedAction = {
      action: BASE_ACTION_DEFINITIONS['defend'],
      wasExhausted: true,
    };
    const result = resolveInteraction(
      resolved('normal_attack'),
      exhausted,
    );
    // Exhausted defend still gives damage reduction
    expect(result.defenderDamageReduction).toBe(
      COMBAT_ACTION_CONSTANTS.DEFEND_DAMAGE_REDUCTION,
    );
    expect(result.attackerHitOverride).toBe('normal');
  });

  it('preserves resolved action references in the result', () => {
    const a = resolved('normal_attack');
    const b = resolved('defend');
    const result = resolveInteraction(a, b);
    expect(result.attackerAction).toBe(a);
    expect(result.defenderAction).toBe(b);
  });
});
