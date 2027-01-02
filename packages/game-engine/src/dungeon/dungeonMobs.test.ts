import { describe, expect, it } from 'vitest';
import type { MobTemplate } from '@pocketrealm/shared';
import { getDungeonMobLevel, getDungeonStrengthPercent, scaleDungeonMob } from './dungeonMobs';

const MOB: MobTemplate = {
  id: 'wolf', name: 'Wolf', zoneId: 'forest', level: 10, hp: 50, accuracy: 20, defence: 8, magicDefence: 4, evasion: 6,
  damageMin: 4, damageMax: 9, xpReward: 20, encounterWeight: 1, spellPattern: [], damageType: 'physical',
};

function scaled(overrides: Partial<MobTemplate>, role: string, playerLevel: number, floor: number) {
  const { hp, accuracy, defence, magicDefence, evasion, damageMin, damageMax, xpReward } =
    scaleDungeonMob({ ...MOB, ...overrides }, role, playerLevel, floor);
  return { hp, accuracy, defence, magicDefence, evasion, damageMin, damageMax, xpReward };
}

describe('getDungeonStrengthPercent', () => {
  it('grows faster the deeper the floor', () => {
    expect([1, 2, 5, 10, 20].map(getDungeonStrengthPercent)).toEqual([80, 88, 117, 179, 352]);
  });
});

describe('getDungeonMobLevel', () => {
  it('follows the player, but only half as fast above level 30', () => {
    expect([1, 30, 31, 32, 50].map(getDungeonMobLevel)).toEqual([1, 30, 30, 31, 40]);
  });
});

describe('scaleDungeonMob', () => {
  it('changes only HP, damage and XP of a monster that has the level of the player', () => {
    expect(scaled({}, 'trash', 10, 1)).toEqual({
      hp: 40, accuracy: 20, defence: 8, magicDefence: 4, evasion: 6, damageMin: 3, damageMax: 7, xpReward: 12,
    });
  });

  it('brings a monster to the level of the player', () => {
    expect(scaled({}, 'trash', 30, 1)).toEqual({
      hp: 96, accuracy: 34, defence: 18, magicDefence: 9, evasion: 10, damageMin: 7, damageMax: 15, xpReward: 31,
    });
    expect(scaled({}, 'trash', 2, 1)).toEqual({
      hp: 17, accuracy: 14, defence: 4, magicDefence: 2, evasion: 4, damageMin: 1, damageMax: 3, xpReward: 4,
    });
  });

  it('makes HP and damage stronger on deeper floors, not the XP', () => {
    expect(scaled({}, 'trash', 10, 10)).toMatchObject({ hp: 89, damageMin: 7, damageMax: 16, defence: 8, xpReward: 12 });
  });

  // The live database still calls the mini-bosses of most families bosses
  it.each(['mini_boss', 'boss'])('takes out what a named %s has by itself, because its role adds it again', (role) => {
    expect(scaled({ hp: 100, damageMin: 8, damageMax: 18, defence: 16, magicDefence: 8, xpReward: 40 }, role, 10, 1)).toEqual({
      hp: 40, accuracy: 20, defence: 10, magicDefence: 5, evasion: 6, damageMin: 4, damageMax: 9, xpReward: 12,
    });
  });

  it('never goes below one HP, one damage and one XP', () => {
    const weak = { hp: 1, accuracy: 1, defence: 0, magicDefence: 0, evasion: 0, damageMin: 1, damageMax: 1, xpReward: 1 };
    expect(scaled(weak, 'trash', 1, 1)).toEqual(weak);
  });
});
