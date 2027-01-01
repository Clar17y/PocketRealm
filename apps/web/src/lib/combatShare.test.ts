import { describe, expect, it } from 'vitest';
import {
  resolvePlayerMaxHp,
  resolveMobMaxHp,
  formatCombatShareText,
  formatEncounterSiteShareText,
  type ShareCombatLogEntry,
  type CombatShareInput,
} from './combatShare';
import type { ExpeditionRoundLog } from '@pocketrealm/shared';

describe('resolvePlayerMaxHp', () => {
  it('returns explicit value when provided and > 0', () => {
    expect(resolvePlayerMaxHp([], 100)).toBe(100);
  });

  it('returns undefined for explicit value of 0', () => {
    expect(resolvePlayerMaxHp([], 0)).toBeUndefined();
  });

  it('returns undefined for negative explicit value', () => {
    expect(resolvePlayerMaxHp([], -5)).toBeUndefined();
  });

  it('extracts max from log entries when no explicit', () => {
    const log: ShareCombatLogEntry[] = [
      { round: 1, actor: 'combatantA', combatantAHpAfter: 80 },
      { round: 2, actor: 'combatantB', combatantAHpAfter: 100 },
      { round: 3, actor: 'combatantA', combatantAHpAfter: 60 },
    ];
    expect(resolvePlayerMaxHp(log)).toBe(100);
  });

  it('returns undefined for empty log', () => {
    expect(resolvePlayerMaxHp([])).toBeUndefined();
  });

  it('returns undefined when log has no playerHpAfter values', () => {
    const log: ShareCombatLogEntry[] = [
      { round: 1, actor: 'combatantA' },
    ];
    expect(resolvePlayerMaxHp(log)).toBeUndefined();
  });
});

describe('resolveMobMaxHp', () => {
  it('returns explicit value when provided', () => {
    expect(resolveMobMaxHp([], 50)).toBe(50);
  });

  it('extracts max from log entries', () => {
    const log: ShareCombatLogEntry[] = [
      { round: 1, actor: 'combatantA', combatantBHpAfter: 40 },
      { round: 2, actor: 'combatantB', combatantBHpAfter: 50 },
    ];
    expect(resolveMobMaxHp(log)).toBe(50);
  });

  it('returns undefined for empty log', () => {
    expect(resolveMobMaxHp([])).toBeUndefined();
  });
});

describe('formatCombatShareText', () => {
  it('formats full combat share text', () => {
    const input: CombatShareInput = {
      outcome: 'victory',
      mobName: 'Goblin',
      zoneName: 'Dark Forest',
      log: [
        { round: 1, actor: 'combatantA', damage: 10, combatantAHpAfter: 90, combatantBHpAfter: 40 },
        { round: 1, actor: 'combatantB', damage: 5, combatantAHpAfter: 85, combatantBHpAfter: 40 },
      ],
      rewards: {
        xp: 100,
        skillXpGrants: [{ skillType: 'melee', xpAfterEfficiency: 50 }],
        loot: [{ itemTemplateId: 'gold-coin', quantity: 10, itemName: 'Gold Coin' }],
      },
      playerMaxHp: 100,
      mobMaxHp: 50,
    };

    const text = formatCombatShareText(input);
    expect(text).toContain('PocketRealm Combat Log');
    expect(text).toContain('Outcome: victory');
    expect(text).toContain('Mob: Goblin');
    expect(text).toContain('Zone: Dark Forest');
    expect(text).toContain('R1 You 10 dmg');
    expect(text).toContain('XP: 100');
    expect(text).toContain('melee: +50 XP');
    expect(text).toContain('Gold Coin x10');
  });

  it('says which attack a monster announced', () => {
    const text = formatCombatShareText({
      outcome: 'victory',
      log: [
        { round: 2, actor: 'combatantB', action: 'announce', actionName: 'Heavy Blow', combatantAHpAfter: 90, combatantBHpAfter: 40 },
        { round: 2, actor: 'combatantB', action: 'attack', actionName: 'Heavy Blow', damage: 20, combatantAHpAfter: 70, combatantBHpAfter: 40 },
      ],
      rewards: { xp: 50, loot: [] },
    });

    expect(text).toContain('R2 Mob prepares Heavy Blow\nR2 Mob 20 dmg | You 70/90 | Mob 40/40');
  });

  it('handles evaded attacks', () => {
    const input: CombatShareInput = {
      outcome: 'victory',
      log: [
        { round: 1, actor: 'combatantB', evaded: true, combatantAHpAfter: 100, combatantBHpAfter: 30 },
      ],
      rewards: { xp: 50, loot: [] },
    };

    const text = formatCombatShareText(input);
    expect(text).toContain('Dodged');
  });

  it('handles misses', () => {
    const input: CombatShareInput = {
      outcome: 'victory',
      log: [
        {
          round: 1,
          actor: 'combatantA',
          roll: 3,
          hitChance: 0.25,
          hitRollValue: 0.9,
          attackerHitScore: 12,
          defenderAvoidScore: 4,
          combatantAHpAfter: 100,
          combatantBHpAfter: 50,
        },
      ],
      rewards: { xp: 50, loot: [] },
    };

    const text = formatCombatShareText(input);
    expect(text).toContain('Miss');
  });

  it('does not infer misses from bare legacy roll fields', () => {
    const input: CombatShareInput = {
      outcome: 'victory',
      log: [
        { round: 1, actor: 'combatantA', roll: 3, combatantAHpAfter: 100, combatantBHpAfter: 50 },
      ],
      rewards: { xp: 50, loot: [] },
    };

    const text = formatCombatShareText(input);
    expect(text).not.toContain('Miss');
  });

  it('handles no loot', () => {
    const input: CombatShareInput = {
      outcome: 'victory',
      log: [],
      rewards: { xp: 50, loot: [] },
    };

    const text = formatCombatShareText(input);
    expect(text).not.toContain('Loot:');
  });

  it('uses itemTemplateId when itemName is null', () => {
    const input: CombatShareInput = {
      outcome: 'victory',
      log: [],
      rewards: {
        xp: 50,
        loot: [{ itemTemplateId: 'tpl-ore', quantity: 1, itemName: null }],
      },
    };

    const text = formatCombatShareText(input);
    expect(text).toContain('tpl-ore');
  });
});

describe('formatEncounterSiteShareText', () => {
  it('formats encounter room logs with enemy damage rolls', () => {
    const round: ExpeditionRoundLog = {
      round: 1,
      roomIndex: 0,
      phases: {
        playerAttacks: [
          {
            playerId: 'self',
            username: 'Hero',
            actionId: 'light_attack',
            actionLabel: 'Light Attack',
            targetMobId: 'mob-1',
            targetMobName: 'Goblin',
            hitChance: 0.8,
            hitRollValue: 0.2,
            attackerHitScore: 12,
            defenderAvoidScore: 4,
            hit: true,
            crit: false,
            damageRoll: 9,
            totalDamage: 7,
            staminaCost: 2,
            manaCost: 0,
          },
        ],
        defences: [],
        mobActions: [
          {
            mobId: 'mob-1',
            mobName: 'Goblin',
            actionId: 'claw',
            actionLabel: 'Claw',
            targetMode: 'single_target',
            wasTelegraphed: false,
            targets: [
              {
                playerId: 'self',
                username: 'Hero',
                damageTaken: 5,
                blocked: false,
                dodged: false,
                knockedOut: false,
                damageRoll: 8,
              },
              {
                playerId: 'friend',
                username: 'Friend',
                damageTaken: 2,
                blocked: false,
                dodged: false,
                glanced: true,
                knockedOut: false,
                damageRoll: 8,
              },
            ],
          },
        ],
        healing: [],
        effectTicks: [],
        outcome: {
          mobsAlive: 1,
          mobsKilled: 0,
          playersAlive: 1,
          playersKnockedOut: 0,
          roomCleared: false,
          wipe: false,
        },
      },
      telegraphs: [],
    };

    const text = formatEncounterSiteShareText({
      outcome: 'Cleared',
      siteName: 'Goblin Camp',
      zoneName: 'Greenwood',
      room: 1,
      totalRooms: 3,
      rounds: [round],
      rewards: { xp: 25 },
    });

    expect(text).toContain('PocketRealm Encounter Site Combat Log');
    expect(text).toContain('Site: Goblin Camp');
    expect(text).toContain('Room: 1/3');
    expect(text).toContain('R1 Hero -> Goblin: HIT 7 dmg (roll 9 raw)');
    expect(text).toContain('R1 Goblin -> Hero: 5 dmg (roll 8 raw)');
    expect(text).toContain('R1 Goblin -> Friend: GLANCED 2 dmg (roll 8 raw)');
    expect(text).toContain('XP: 25');
  });

  it('includes moves without a target from encounter room logs', () => {
    const round: ExpeditionRoundLog = {
      round: 2,
      roomIndex: 0,
      phases: {
        playerAttacks: [],
        defences: [
          {
            entryType: 'defensive',
            playerId: 'self',
            username: 'Hero',
            actionId: 'defend',
            actionLabel: 'Defend',
          },
        ],
        mobActions: [
          {
            mobId: 'mob-1',
            mobName: 'Goblin',
            actionId: 'staggered',
            actionLabel: 'Staggered',
            targetMode: 'single_target',
            wasTelegraphed: false,
            targets: [],
          },
        ],
        healing: [],
        effectTicks: [],
        outcome: {
          mobsAlive: 1,
          mobsKilled: 0,
          playersAlive: 1,
          playersKnockedOut: 0,
          roomCleared: false,
          wipe: false,
        },
      },
      telegraphs: [],
    };

    const text = formatEncounterSiteShareText({
      outcome: 'In Progress',
      rounds: [round],
      rewards: { xp: 0 },
    });

    expect(text).toContain('R2 Hero: Defend');
    expect(text).toContain('R2 Goblin: Staggered');
  });

  it('names the floor of the Endless Dungeon in place of a room', () => {
    const text = formatEncounterSiteShareText({ outcome: 'Victory', siteName: 'Endless Dungeon', floor: 7, rounds: [] });

    expect(text).toContain('Site: Endless Dungeon\nFloor: 7\n');
    expect(text).not.toContain('Room:');
  });

  it('includes live encounter chest materials and recipe in share text', () => {
    const text = formatEncounterSiteShareText({
      outcome: 'Victory',
      rounds: [],
      rewards: { xp: 0 },
      chestReward: {
        rarity: 'rare',
        materials: [
          { itemTemplateId: 'iron-ore', name: 'Iron Ore', quantity: 3 },
        ],
        recipe: { recipeId: 'recipe-1', name: 'Iron Sword' },
      },
    });

    expect(text).toContain('Rare Chest');
    expect(text).toContain('- Iron Ore x3');
    expect(text).toContain('Recipe: Iron Sword');
  });

  it('includes saved encounter chest loot and recipe in share text', () => {
    const text = formatEncounterSiteShareText({
      outcome: 'Victory',
      rounds: [],
      rewards: { xp: 0 },
      chestReward: {
        chestRarity: 'common',
        loot: [
          { itemTemplateId: 'oak-log', itemName: 'Oak Log', quantity: 2 },
        ],
        recipeUnlocked: { recipeName: 'Oak Bow' },
      },
    });

    expect(text).toContain('Common Chest');
    expect(text).toContain('- Oak Log x2');
    expect(text).toContain('Recipe: Oak Bow');
  });
});
