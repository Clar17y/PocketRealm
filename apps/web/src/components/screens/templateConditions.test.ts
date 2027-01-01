import { describe, expect, it } from 'vitest';
import {
  conditionKey, conditionSummary, needsTarget, REACTION_CONDITIONS, suggestCondition, toCondition,
} from './templateConditions';

describe('toCondition', () => {
  it('builds every condition of the list so that the list finds it again', () => {
    for (const key of Object.keys(REACTION_CONDITIONS)) {
      expect(conditionKey(toCondition(key))).toBe(key);
    }
  });

  it('keeps a number as long as it means the same', () => {
    const low = { ...toCondition('hp_below'), threshold: 35 };

    expect(toCondition('stamina_above', low)).toEqual({ type: 'resource_above', resource: 'stamina', threshold: 35 });
    expect(toCondition('enemies_at_least', low)).toEqual({ type: 'enemies_at_least', threshold: 3 });
  });

  it('keeps the effect from buff to buff, but not from buff to debuff', () => {
    const buff = { ...toCondition('has_buff'), effectName: 'Battle Cry' };

    expect(toCondition('no_buff', buff).effectName).toBe('Battle Cry');
    expect(toCondition('has_debuff', buff).effectName).toBe('');
  });
});

describe('conditionSummary', () => {
  it('describes what a reaction sees of the enemies', () => {
    const summaries = ['physical_announced', 'magic_announced', 'enemies_at_least', 'target_hp_below']
      .map((key) => conditionSummary(toCondition(key)));

    expect(summaries).toEqual([
      'Physical attack announced, 15% of max HP or more',
      'Magic attack announced, 15% of max HP or more',
      '3 or more enemies',
      'HP of the target below 30%',
    ]);
  });
});

describe('suggestCondition', () => {
  it.each([
    ['counter', 'physical_announced'],
    ['ward', 'magic_announced'],
    ['whirlwind', 'enemies_at_least'],
    ['use_mana_potion', 'mana_below'],
    ['use_cleanse_potion', 'any_debuff'],
    ['minor_heal', 'hp_below'],
    ['heavy_attack', 'hp_below'],
  ])('suggests for %s the condition %s', (actionId, key) => {
    expect(conditionKey(suggestCondition(actionId))).toBe(key);
  });
});

describe('needsTarget', () => {
  it('asks for a target only if something hits a single enemy', () => {
    expect(needsTarget({ actionId: 'light_attack' })).toBe(true);
    expect(needsTarget({ actionId: 'defend', condition: toCondition('hp_above'), thenActionId: 'light_attack' })).toBe(true);
    expect(needsTarget({ actionId: 'whirlwind' })).toBe(false);
    expect(needsTarget({ actionId: 'minor_heal' })).toBe(false);
  });

  it('asks for a target if the condition looks at it', () => {
    expect(needsTarget({ actionId: 'whirlwind', condition: toCondition('target_hp_below') })).toBe(true);
  });
});
