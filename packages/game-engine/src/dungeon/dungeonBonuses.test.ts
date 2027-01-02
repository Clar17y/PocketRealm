import { describe, expect, it } from 'vitest';
import type { DungeonBonusId, RaidParticipant } from '@pocketrealm/shared';
import {
  applyDungeonBonuses,
  isDungeonBonusId,
  restAfterDungeonFloor,
  sumDungeonBonus,
  takeDungeonBonus,
} from './dungeonBonuses';

const MAXIMUMS = { maxHp: 150, maxStamina: 120, maxMana: 80 };

const PARTICIPANT: RaidParticipant = {
  playerId: 'player',
  stats: {
    hp: 150, maxHp: 150, attack: 30, accuracy: 30, defence: 25, magicDefence: 15, dodge: 2, evasion: 4,
    damageMin: 7, damageMax: 20, speed: 1, damageType: 'physical', critChance: 0.04, critDamage: 0.1,
  },
  template: [],
  actionDefinitions: {},
  hp: 150, maxHp: 150,
  stamina: 120, maxStamina: 120, staminaRegenPerRound: 10,
  mana: 80, maxMana: 80, manaRegenPerRound: 5,
  templateRound: 1, activeEffects: [], healTargetPlayerId: null, availablePotions: [],
};

function strengthened(bonuses: DungeonBonusId[], floor = 1) {
  return applyDungeonBonuses(PARTICIPANT, bonuses, 20, floor);
}

describe('sumDungeonBonus', () => {
  it('lets a bonus that is taken again add half of what it added the time before', () => {
    const rhythm = (times: number) =>
      sumDungeonBonus(Array.from({ length: times }, () => 'battle_rhythm' as const), 'regenPercent');
    expect([0, 1, 2, 3, 4].map(rhythm)).toEqual([0, 20, 30, 35, 37.5]);
  });

  it('counts every kind of bonus for itself, in whatever order they are taken', () => {
    expect(sumDungeonBonus(['keen_edge', 'hawk_eye', 'keen_edge', 'hawk_eye'], 'damagePercent')).toBe(18);
    expect(sumDungeonBonus(['hawk_eye', 'keen_edge', 'hawk_eye', 'keen_edge'], 'critChancePoints')).toBe(15);
  });
});

describe('applyDungeonBonuses', () => {
  it('changes nothing without a bonus', () => {
    expect(strengthened([])).toEqual(PARTICIPANT);
  });

  it('adds up bonuses that are taken more than once', () => {
    expect(strengthened(['keen_edge']).stats).toMatchObject({ damageMin: 8, damageMax: 22 });
    // 12% + 6% + 3%
    expect(strengthened(['keen_edge', 'keen_edge', 'keen_edge']).stats).toMatchObject({ damageMin: 8, damageMax: 24 });
  });

  it('lets Giant Slayer count only where an elite or a mini-boss waits', () => {
    expect(strengthened(['giant_slayer'], 4).stats.damageMax).toBe(20);
    expect(strengthened(['giant_slayer'], 5).stats.damageMax).toBe(27);
    expect(strengthened(['giant_slayer', 'keen_edge'], 10).stats.damageMax).toBe(29);
  });

  it('raises critical hits, defence, avoidance and regeneration', () => {
    const { stats, staminaRegenPerRound, manaRegenPerRound } =
      strengthened(['hawk_eye', 'stone_skin', 'light_step', 'battle_rhythm']);
    expect(stats.critChance).toBeCloseTo(0.14);
    expect(stats.critDamage).toBeCloseTo(0.3);
    expect(stats).toMatchObject({ defence: 30, magicDefence: 18, dodge: 5, evasion: 4 });
    expect(staminaRegenPerRound).toBe(12);
    expect(manaRegenPerRound).toBe(6);
  });

  it('raises maximum HP', () => {
    const result = strengthened(['stout_heart', 'stout_heart']);
    expect(result.maxHp).toBe(168);
    expect(result.stats.maxHp).toBe(168);
  });
});

describe('restAfterDungeonFloor', () => {
  it('brings back a part of everything', () => {
    expect(restAfterDungeonFloor({ hp: 50, stamina: 10.6, mana: 0 }, MAXIMUMS, []))
      .toEqual({ hp: 73, stamina: 70, mana: 40 });
  });

  it('heals more with Mending and never above the maximum', () => {
    expect(restAfterDungeonFloor({ hp: 50, stamina: 100, mana: 79 }, MAXIMUMS, ['mending', 'mending']))
      .toEqual({ hp: 95, stamina: 120, mana: 80 });
    expect(restAfterDungeonFloor({ hp: 149, stamina: 0, mana: 0 }, MAXIMUMS, ['mending']).hp).toBe(150);
  });
});

describe('takeDungeonBonus', () => {
  const tired = { hp: 30, stamina: 10, mana: 5 };

  it('heals at once with Second Wind, as much the second time', () => {
    expect(takeDungeonBonus(tired, MAXIMUMS, [], 'second_wind')).toEqual({ hp: 105, stamina: 10, mana: 5 });
    expect(takeDungeonBonus(tired, MAXIMUMS, ['second_wind'], 'second_wind')).toEqual({ hp: 105, stamina: 10, mana: 5 });
  });

  it('fills stamina and mana with Deep Breath', () => {
    expect(takeDungeonBonus(tired, MAXIMUMS, [], 'deep_breath')).toEqual({ hp: 68, stamina: 120, mana: 80 });
  });

  it('fills what Stout Heart adds', () => {
    expect(takeDungeonBonus(tired, MAXIMUMS, [], 'stout_heart')).toEqual({ hp: 42, stamina: 10, mana: 5 });
    expect(takeDungeonBonus(tired, MAXIMUMS, ['stout_heart'], 'stout_heart')).toEqual({ hp: 36, stamina: 10, mana: 5 });
  });

  it('changes nothing else at once', () => {
    expect(takeDungeonBonus(tired, MAXIMUMS, [], 'keen_edge')).toEqual(tired);
  });
});

describe('isDungeonBonusId', () => {
  it('knows the bonuses only', () => {
    expect(['keen_edge', 'toString', '', null, 3].map(isDungeonBonusId)).toEqual([true, false, false, false, false]);
  });
});
