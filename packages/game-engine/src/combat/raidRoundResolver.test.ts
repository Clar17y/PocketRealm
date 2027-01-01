import { BASE_ACTION_DEFINITIONS } from '@pocketrealm/shared/constants/combatActionDefinitions';
import { BOSS_ACTION_DEFINITIONS } from '@pocketrealm/shared/constants/bossTemplateDefinitions';
import { describe, it, expect } from 'vitest';
import type {
  CombatantStats,
  ActionDefinition,
  BossTemplateAction,
  RaidRoundInput,
  RaidParticipant,
  ExpeditionMobState,
  CombatPotion,
  ReactionConditionType,
} from '@pocketrealm/shared';
import { COMBAT_ACTION_CONSTANTS, ENCOUNTER_SITE_ROLE_CONSTANTS, HIT_CURVE_CONSTANTS, ORIGINAL_GAME_NUMBERS } from '@pocketrealm/shared';
import { resolveRaidRound } from './raidRoundResolver';
import type { RaidRoundRng } from './raidRoundResolver';
import { applyDefenceReduction, calculateHitChance } from './damageCalculator';
import { initThreatTable } from './threatSystem';

// --- Helpers ---

function makeStats(overrides: Partial<CombatantStats> = {}): CombatantStats {
  return {
    hp: 100, maxHp: 100, attack: 20, accuracy: 10, defence: 5,
    magicDefence: 3, dodge: 5, evasion: 0, damageMin: 8, damageMax: 12,
    speed: 0, critChance: 0, critDamage: 0, damageType: 'physical',
    ...overrides,
  };
}

function makeParticipant(overrides: Partial<RaidParticipant> = {}): RaidParticipant {
  return {
    playerId: 'p1',
    stats: makeStats(),
    template: [{ actionId: 'normal_attack', sortOrder: 0 }],
    actionDefinitions: { ...BASE_ACTION_DEFINITIONS },
    hp: 100,
    maxHp: 100,
    stamina: 100,
    maxStamina: 100,
    staminaRegenPerRound: 10,
    mana: 50,
    maxMana: 50,
    manaRegenPerRound: 5,
    templateRound: 1,
    activeEffects: [],
    healTargetPlayerId: null,
    availablePotions: [],
    ...overrides,
  };
}

function makePotion(overrides: Partial<CombatPotion> = {}): CombatPotion {
  return {
    name: 'Health Potion',
    healAmount: 50,
    templateId: 'potion-hp-1',
    potionType: 'hp',
    ...overrides,
  };
}

function makeMob(overrides: Partial<ExpeditionMobState> = {}): ExpeditionMobState {
  return {
    id: 'mob1',
    mobTemplateId: 'goblin',
    name: 'Goblin',
    prefix: null,
    hp: 80,
    maxHp: 80,
    stats: makeStats({ damageMin: 10, damageMax: 15, dodge: 3, defence: 4, magicDefence: 2 }),
    actionTemplate: [{ actionId: 'boss_physical_attack', targetMode: 'single_target' }],
    activeEffects: [],
    ...overrides,
  };
}

function makeInput(overrides: Partial<RaidRoundInput> = {}): RaidRoundInput {
  const participants = overrides.participants ?? [makeParticipant()];
  return {
    mobs: overrides.mobs ?? [makeMob()],
    participants,
    threatTable: overrides.threatTable ?? initThreatTable(participants.map(p => p.playerId)),
    roundNumber: overrides.roundNumber ?? 1,
    numbers: overrides.numbers ?? ORIGINAL_GAME_NUMBERS,
    environmentalDotPercent: overrides.environmentalDotPercent,
    summonPool: overrides.summonPool,
    splashCascade: overrides.splashCascade,
    counterStaggers: overrides.counterStaggers,
  };
}

// Deterministic RNG: always hit (roll 0 is below any positive hitChance), never crit, fixed damage at min
const alwaysHitRng: RaidRoundRng = {
  rollHitChance: () => 0,
  rollDamage: (min: number, _max: number) => min,
  rollCrit: (_chance: number) => false,
};

// Always miss (roll 1.0 is above any hitChance < 1)
const alwaysMissRng: RaidRoundRng = {
  rollHitChance: () => 1,
  rollDamage: (min: number, _max: number) => min,
  rollCrit: (_chance: number) => false,
};

const alwaysCritRng: RaidRoundRng = {
  rollHitChance: () => 0,
  rollDamage: (_min: number, max: number) => max,
  rollCrit: (_chance: number) => true,
};

describe('resolveRaidRound', () => {
  describe('basic round: 2 participants vs 2 mobs', () => {
    it('all actors act and damage is dealt', () => {
      const p1 = makeParticipant({ playerId: 'p1' });
      const p2 = makeParticipant({ playerId: 'p2' });
      const mob1 = makeMob({ id: 'mob1', hp: 80 });
      const mob2 = makeMob({ id: 'mob2', hp: 80 });

      const result = resolveRaidRound(
        makeInput({ participants: [p1, p2], mobs: [mob1, mob2] }),
        alwaysHitRng,
      );

      // Both players should have acted
      expect(result.participantResults).toHaveLength(2);
      expect(result.participantResults[0].actionId).toBe('normal_attack');
      expect(result.participantResults[1].actionId).toBe('normal_attack');

      // Both players should have dealt damage
      expect(result.participantResults[0].damageDealt).toBeGreaterThan(0);
      expect(result.participantResults[1].damageDealt).toBeGreaterThan(0);

      // Both mobs should have attacked
      expect(result.mobActionResults).toHaveLength(2);
      expect(result.mobActionResults[0].damageDealt).toBeGreaterThan(0);
      expect(result.mobActionResults[1].damageDealt).toBeGreaterThan(0);
    });

    it('preserves encounter roles on surviving mobs', () => {
      const p1 = makeParticipant({ playerId: 'p1' });
      const mob1 = makeMob({ id: 'mob1', role: 'mini_boss' });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysMissRng,
      );

      expect(result.mobsAfter).toHaveLength(1);
      expect(result.mobsAfter[0]?.role).toBe('mini_boss');
    });

    it('logs the name of an action that only a later participant has unlocked', () => {
      const { normal_attack, fire_bolt } = BASE_ACTION_DEFINITIONS;
      const p1 = makeParticipant({ playerId: 'p1', actionDefinitions: { normal_attack } });
      const p2 = makeParticipant({ playerId: 'p2', actionDefinitions: { fire_bolt }, template: [{ actionId: 'fire_bolt', sortOrder: 0 }] });

      const result = resolveRaidRound(makeInput({ participants: [p1, p2] }), alwaysHitRng);

      expect(result.roundLog.phases.playerAttacks).toMatchObject([{ actionLabel: 'Normal Attack' }, { actionLabel: 'Fire Bolt' }]);
    });
  });

  describe('auto-target lowest HP mob', () => {
    it('single-target attacks hit the mob with lowest HP', () => {
      const p1 = makeParticipant({ playerId: 'p1' });
      const mob1 = makeMob({ id: 'mob1', hp: 80 });
      const mob2 = makeMob({ id: 'mob2', hp: 30 }); // lower HP

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1, mob2] }),
        alwaysHitRng,
      );

      // Player should target mob2 (lower HP)
      expect(result.participantResults[0].targetMobId).toBe('mob2');
    });
  });

  describe('AoE hits all mobs', () => {
    it('an AoE action damages all surviving mobs', () => {
      // AoE actions: cleave, scatter_shot, volley, frost_nova, blizzard, whirlwind, meteor_strike
      // For the test, let's use a custom AoE action
      const aoeAction: ActionDefinition = {
        id: 'test_aoe',
        name: 'AoE Blast',
        description: 'Hits all mobs',
        actionType: 'damage_spell',
        category: 'offensive',
        cost: { stamina: 0, mana: 10 },
        damageMultiplier: 1.0,
        damageType: 'magic',
        // We mark as AoE via the isAoe convention — but looking at the type,
        // there's no isAoe field. The task says AoE is determined by action.
        // Let me check: "Single-target: find mob with lowest HP"
        // "AoE: target all surviving mobs"
        // The choice between single/AoE depends on the action definition.
        // AoE is determined by action IDs in AOE_ACTION_IDS set.
        // But there's no explicit isAoe flag on ActionDefinition.
        // I'll use the convention that certain actionTypes or specific IDs are AoE.
      };

      // Actually, based on the task description:
      // "Players auto-target lowest HP mob (single-target) or all mobs (AoE)"
      // The codebase uses specific action IDs for AoE. Let me use volley which is a known AoE.
      const p1 = makeParticipant({
        playerId: 'p1',
        template: [{ actionId: 'volley', sortOrder: 0 }],
        actionDefinitions: { ...BASE_ACTION_DEFINITIONS },
      });
      const mob1 = makeMob({ id: 'mob1', hp: 80 });
      const mob2 = makeMob({ id: 'mob2', hp: 80 });
      const mob3 = makeMob({ id: 'mob3', hp: 80 });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1, mob2, mob3] }),
        alwaysHitRng,
      );

      // All mobs should have taken damage
      const totalDamage = result.participantResults[0].damageDealt;
      expect(totalDamage).toBeGreaterThan(0);

      // All mobs should have reduced HP
      for (const mob of result.mobsAfter) {
        expect(mob.hp).toBeLessThan(80);
      }
    });
  });

  describe('dead mob removal', () => {
    it('mob killed mid-round is removed from mobsAfter', () => {
      const p1 = makeParticipant({
        playerId: 'p1',
        stats: makeStats({ damageMin: 200, damageMax: 200 }),
      });
      const mob1 = makeMob({ id: 'mob1', hp: 5 }); // will die
      const mob2 = makeMob({ id: 'mob2', hp: 80 });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1, mob2] }),
        alwaysHitRng,
      );

      // mob1 should not be in mobsAfter (was killed)
      const mobIds = result.mobsAfter.map(m => m.id);
      expect(mobIds).not.toContain('mob1');
      expect(mobIds).toContain('mob2');
    });
  });

  describe('room cleared', () => {
    it('all mobs die results in roomCleared: true', () => {
      const p1 = makeParticipant({
        playerId: 'p1',
        stats: makeStats({ damageMin: 200, damageMax: 200 }),
      });
      const mob1 = makeMob({ id: 'mob1', hp: 5 });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysHitRng,
      );

      expect(result.roomCleared).toBe(true);
      expect(result.mobsAfter).toHaveLength(0);
    });
  });

  describe('all players dead', () => {
    it('all players KO\'d results in allPlayersDead: true', () => {
      const p1 = makeParticipant({ playerId: 'p1', hp: 1, maxHp: 100 });
      const p2 = makeParticipant({ playerId: 'p2', hp: 1, maxHp: 100 });
      const mob1 = makeMob({
        id: 'mob1',
        stats: makeStats({ damageMin: 100, damageMax: 100 }),
        actionTemplate: [{ actionId: 'boss_earthquake', targetMode: 'aoe' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1, p2], mobs: [mob1] }),
        alwaysHitRng,
      );

      expect(result.allPlayersDead).toBe(true);
    });
  });

  describe('threat-based mob targeting', () => {
    it('mobs attack highest-threat player', () => {
      const p1 = makeParticipant({ playerId: 'tank', hp: 200, maxHp: 200, template: [{ actionId: 'defend', sortOrder: 0 }] });
      const p2 = makeParticipant({ playerId: 'dps', hp: 200, maxHp: 200, template: [{ actionId: 'defend', sortOrder: 0 }] });
      const threatTable = initThreatTable(['tank', 'dps']);
      threatTable[0].threat = 500; // tank has more threat
      threatTable[1].threat = 100;

      const mob1 = makeMob({ id: 'mob1' });

      const result = resolveRaidRound(
        makeInput({ participants: [p1, p2], mobs: [mob1], threatTable }),
        alwaysHitRng,
      );

      // Mob should have targeted the tank
      expect(result.mobActionResults[0].targetPlayerIds).toContain('tank');
      const tankResult = result.participantResults.find(r => r.playerId === 'tank')!;
      expect(tankResult.damageTaken).toBeGreaterThan(0);
    });
  });

  describe('counter avoids physical', () => {
    it('player countering takes no damage from physical mob attack', () => {
      const p1 = makeParticipant({
        playerId: 'p1',
        hp: 200,
        maxHp: 200,
        template: [{ actionId: 'counter', sortOrder: 0 }],
        stamina: 100,
      });
      const mob1 = makeMob({
        id: 'mob1',
        actionTemplate: [{ actionId: 'boss_physical_attack', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysHitRng,
      );

      expect(result.participantResults[0].damageTaken).toBe(0);
    });
  });

  describe('ward avoids magic', () => {
    it('player warding resists magic mob attack', () => {
      const p1 = makeParticipant({
        playerId: 'p1',
        hp: 200,
        maxHp: 200,
        template: [{ actionId: 'ward', sortOrder: 0 }],
        mana: 100,
      });
      const mob1 = makeMob({
        id: 'mob1',
        actionTemplate: [{ actionId: 'boss_magic_attack', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysHitRng,
      );

      expect(result.participantResults[0].damageTaken).toBe(0);
    });
  });

  describe('multiple mob attacks', () => {
    it('3 mobs each attack independently (3 separate damage events)', () => {
      const p1 = makeParticipant({ playerId: 'p1', hp: 500, maxHp: 500 });
      const mob1 = makeMob({ id: 'mob1' });
      const mob2 = makeMob({ id: 'mob2' });
      const mob3 = makeMob({ id: 'mob3' });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1, mob2, mob3] }),
        alwaysHitRng,
      );

      // 3 mob action results
      expect(result.mobActionResults).toHaveLength(3);
      expect(result.mobActionResults[0].mobId).toBe('mob1');
      expect(result.mobActionResults[1].mobId).toBe('mob2');
      expect(result.mobActionResults[2].mobId).toBe('mob3');

      // Each dealt damage
      for (const mar of result.mobActionResults) {
        expect(mar.damageDealt).toBeGreaterThan(0);
      }

      // Player took cumulative damage from all 3
      expect(result.participantResults[0].damageTaken).toBeGreaterThan(0);
    });
  });

  describe('environmental DoT', () => {
    it('all players take % max HP damage when dot percent provided', () => {
      const p1 = makeParticipant({ playerId: 'p1', hp: 200, maxHp: 200, template: [{ actionId: 'defend', sortOrder: 0 }] });
      const p2 = makeParticipant({ playerId: 'p2', hp: 100, maxHp: 100, template: [{ actionId: 'defend', sortOrder: 0 }] });

      // Use a boss that does boss_rest (no damage) so we isolate the DoT
      const mob1 = makeMob({
        id: 'mob1',
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({
          participants: [p1, p2],
          mobs: [mob1],
          environmentalDotPercent: 0.1, // 10% max HP
        }),
        alwaysMissRng, // ensure mob misses so damage is only from DoT
      );

      // p1: 10% of 200 = 20 damage
      // p2: 10% of 100 = 10 damage
      expect(result.participantResults[0].damageTaken).toBe(20);
      expect(result.participantResults[0].hpAfter).toBe(180);
      expect(result.participantResults[1].damageTaken).toBe(10);
      expect(result.participantResults[1].hpAfter).toBe(90);
    });

    it('no damage when environmentalDotPercent is not provided', () => {
      const p1 = makeParticipant({ playerId: 'p1', hp: 200, maxHp: 200, template: [{ actionId: 'defend', sortOrder: 0 }] });
      const mob1 = makeMob({
        id: 'mob1',
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysMissRng,
      );

      expect(result.participantResults[0].damageTaken).toBe(0);
    });
  });

  describe('resource deduction', () => {
    it('stamina/mana costs deducted, regen applied', () => {
      // normal_attack costs 15 stamina, 0 mana
      const p1 = makeParticipant({
        playerId: 'p1',
        stamina: 50, maxStamina: 100, staminaRegenPerRound: 10,
        mana: 20, maxMana: 50, manaRegenPerRound: 5,
        template: [{ actionId: 'normal_attack', sortOrder: 0 }],
      });
      const mob1 = makeMob({
        id: 'mob1',
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysHitRng,
      );

      // 50 stamina - 20 (normal_attack cost) + 10 (regen) = 40
      expect(result.participantResults[0].staminaAfter).toBe(40);
      // 20 mana - 0 + 5 (regen) = 25
      expect(result.participantResults[0].manaAfter).toBe(25);
    });

    it('template round advances by 1', () => {
      const p1 = makeParticipant({ playerId: 'p1', templateRound: 3 });
      const result = resolveRaidRound(makeInput({ participants: [p1] }), alwaysHitRng);
      expect(result.participantResults[0].templateRoundAfter).toBe(4);
    });

    it('logs intended actions that fall back to Defend when resources are insufficient', () => {
      const p1 = makeParticipant({
        playerId: 'p1',
        username: 'GuardBot',
        stamina: 0,
        maxStamina: 100,
        mana: 50,
        maxMana: 50,
        template: [{ actionId: 'counter', sortOrder: 0 }],
      });
      const mob1 = makeMob({
        id: 'mob1',
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysHitRng,
      );

      expect(result.participantResults[0].actionId).toBe('defend');
      expect(result.participantResults[0].wasExhausted).toBe(true);
      expect(result.roundLog.phases.playerAttacks).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            entryType: 'exhausted',
            playerId: 'p1',
            username: 'GuardBot',
            intendedActionId: 'counter',
            intendedActionLabel: 'Counter',
            fallbackActionId: 'defend',
            fallbackActionLabel: 'Defend',
            reason: 'stamina',
          }),
        ]),
      );
    });
  });

  describe('channeling vulnerability', () => {
    it('channeling player takes +50% damage from mob attacks', () => {
      // heavy_attack is channeling
      const pChannel = makeParticipant({
        playerId: 'pChannel',
        hp: 500, maxHp: 500,
        template: [{ actionId: 'heavy_attack', sortOrder: 0 }],
      });
      const pNormal = makeParticipant({
        playerId: 'pNormal',
        hp: 500, maxHp: 500,
        template: [{ actionId: 'normal_attack', sortOrder: 0 }],
      });

      const mob = makeMob({
        id: 'mob1',
        actionTemplate: [{ actionId: 'boss_physical_attack', targetMode: 'single_target' }],
      });

      const resultChannel = resolveRaidRound(
        makeInput({ participants: [pChannel], mobs: [mob] }),
        alwaysHitRng,
      );
      const resultNormal = resolveRaidRound(
        makeInput({ participants: [pNormal], mobs: [{ ...mob }] }),
        alwaysHitRng,
      );

      expect(resultChannel.participantResults[0].damageTaken).toBeGreaterThan(
        resultNormal.participantResults[0].damageTaken,
      );
    });
  });

  describe('defend reduces damage', () => {
    it('defending player takes reduced damage from mob', () => {
      const pDefend = makeParticipant({
        playerId: 'pDefend',
        hp: 500, maxHp: 500,
        template: [{ actionId: 'defend', sortOrder: 0 }],
      });
      const pNormal = makeParticipant({
        playerId: 'pNormal',
        hp: 500, maxHp: 500,
        template: [{ actionId: 'normal_attack', sortOrder: 0 }],
      });

      const mob = makeMob({
        id: 'mob1',
        actionTemplate: [{ actionId: 'boss_physical_attack', targetMode: 'single_target' }],
      });

      const resultDefend = resolveRaidRound(
        makeInput({ participants: [pDefend], mobs: [mob] }),
        alwaysHitRng,
      );
      const resultNormal = resolveRaidRound(
        makeInput({ participants: [pNormal], mobs: [{ ...mob }] }),
        alwaysHitRng,
      );

      expect(resultDefend.participantResults[0].damageTaken).toBeLessThan(
        resultNormal.participantResults[0].damageTaken,
      );
    });
  });

  describe('supportive actions', () => {
    it('heal_self restores own HP', () => {
      const p1 = makeParticipant({
        playerId: 'p1',
        hp: 50, maxHp: 100,
        mana: 100, maxMana: 100,
        template: [{ actionId: 'minor_heal', sortOrder: 0 }],
      });
      const mob1 = makeMob({
        id: 'mob1',
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysHitRng,
      );

      expect(result.participantResults[0].healingDone).toBeGreaterThan(0);
      expect(result.participantResults[0].hpAfter).toBeGreaterThan(50);
    });
  });

  describe('mob death prevents mob attack', () => {
    it('dead mob does not attack', () => {
      const p1 = makeParticipant({
        playerId: 'p1',
        hp: 200, maxHp: 200,
        stats: makeStats({ damageMin: 200, damageMax: 200 }),
      });
      const mob1 = makeMob({ id: 'mob1', hp: 5 }); // will be killed by player

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysHitRng,
      );

      // Mob was killed, should not have attacked
      expect(result.participantResults[0].damageTaken).toBe(0);
      expect(result.roomCleared).toBe(true);
    });
  });

  describe('heal_ally targeting', () => {
    it('heal_ally with manual healTargetPlayerId heals that specific player', () => {
      const healer = makeParticipant({
        playerId: 'healer',
        hp: 100, maxHp: 100,
        mana: 100, maxMana: 100,
        template: [{ actionId: 'heal_ally', sortOrder: 0 }],
        healTargetPlayerId: 'wounded',
      });
      const tank = makeParticipant({
        playerId: 'tank',
        hp: 30, maxHp: 100,
        template: [{ actionId: 'defend', sortOrder: 0 }],
      });
      const wounded = makeParticipant({
        playerId: 'wounded',
        hp: 50, maxHp: 100,
        template: [{ actionId: 'defend', sortOrder: 0 }],
      });
      const mob1 = makeMob({
        id: 'mob1',
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [healer, tank, wounded], mobs: [mob1] }),
        alwaysMissRng,
      );

      const healerResult = result.participantResults.find(r => r.playerId === 'healer')!;
      const woundedResult = result.participantResults.find(r => r.playerId === 'wounded')!;
      const tankResult = result.participantResults.find(r => r.playerId === 'tank')!;

      // Healer should have healed
      expect(healerResult.healingDone).toBeGreaterThan(0);
      // Wounded should have received the heal (HP increased from 50)
      expect(woundedResult.hpAfter).toBeGreaterThan(50);
      // Tank should NOT have been healed (still at 30 HP)
      expect(tankResult.hpAfter).toBe(30);
    });

    it('heal_ally with no manual target heals lowest HP player', () => {
      const healer = makeParticipant({
        playerId: 'healer',
        hp: 100, maxHp: 100,
        mana: 100, maxMana: 100,
        template: [{ actionId: 'heal_ally', sortOrder: 0 }],
        healTargetPlayerId: null,
      });
      const highHp = makeParticipant({
        playerId: 'highHp',
        hp: 90, maxHp: 100,
        template: [{ actionId: 'defend', sortOrder: 0 }],
      });
      const lowHp = makeParticipant({
        playerId: 'lowHp',
        hp: 20, maxHp: 100,
        template: [{ actionId: 'defend', sortOrder: 0 }],
      });
      const mob1 = makeMob({
        id: 'mob1',
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [healer, highHp, lowHp], mobs: [mob1] }),
        alwaysMissRng,
      );

      const healerResult = result.participantResults.find(r => r.playerId === 'healer')!;
      const lowHpResult = result.participantResults.find(r => r.playerId === 'lowHp')!;
      const highHpResult = result.participantResults.find(r => r.playerId === 'highHp')!;

      expect(healerResult.healingDone).toBeGreaterThan(0);
      // Lowest HP player should receive the heal
      expect(lowHpResult.hpAfter).toBeGreaterThan(20);
      // High HP player should stay the same
      expect(highHpResult.hpAfter).toBe(90);
    });

    it('heal_ally with dead manual target falls back to lowest HP', () => {
      const healer = makeParticipant({
        playerId: 'healer',
        hp: 100, maxHp: 100,
        mana: 100, maxMana: 100,
        template: [{ actionId: 'heal_ally', sortOrder: 0 }],
        healTargetPlayerId: 'deadPlayer',
      });
      const deadPlayer = makeParticipant({
        playerId: 'deadPlayer',
        hp: 0, maxHp: 100,
        template: [{ actionId: 'defend', sortOrder: 0 }],
      });
      const alivePlayer = makeParticipant({
        playerId: 'alivePlayer',
        hp: 30, maxHp: 100,
        template: [{ actionId: 'defend', sortOrder: 0 }],
      });
      const mob1 = makeMob({
        id: 'mob1',
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [healer, deadPlayer, alivePlayer], mobs: [mob1] }),
        alwaysMissRng,
      );

      const healerResult = result.participantResults.find(r => r.playerId === 'healer')!;
      const aliveResult = result.participantResults.find(r => r.playerId === 'alivePlayer')!;

      // Should fall back to lowest HP alive player
      expect(healerResult.healingDone).toBeGreaterThan(0);
      expect(aliveResult.hpAfter).toBeGreaterThan(30);
    });
  });

  describe('potions in raid', () => {
    it('use_hp_potion with available potions heals player, potion consumed, sickness applied', () => {
      const potion = makePotion({ healAmount: 40 });
      const p1 = makeParticipant({
        playerId: 'p1',
        hp: 50, maxHp: 100,
        template: [{ actionId: 'use_hp_potion', sortOrder: 0 }],
        availablePotions: [potion],
        activeEffects: [],
      });
      const mob1 = makeMob({
        id: 'mob1',
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysMissRng,
      );

      const pr = result.participantResults[0];
      // HP should increase by 40 (50 + 40 = 90)
      expect(pr.hpAfter).toBe(90);
      expect(pr.healingDone).toBe(40);

      // Potion should be consumed
      expect(pr.potionsConsumed).toHaveLength(1);
      expect(pr.potionsConsumed[0].templateId).toBe('potion-hp-1');
      expect(pr.potionsConsumed[0].healAmount).toBe(40);

      // allPotionsConsumed on the result
      expect(result.allPotionsConsumed).toHaveLength(1);

      // Potion sickness should be applied
      const sickness = pr.activeEffectsAfter.find(e => e.stat === 'potionSickness');
      expect(sickness).toBeDefined();
      // Sickness rounds = POTION_SICKNESS_ROUNDS - 1 (ticked once)
      expect(sickness!.roundsRemaining).toBe(COMBAT_ACTION_CONSTANTS.POTION_SICKNESS_ROUNDS - 1);
    });

    it('use_hp_potion consumes the strongest matching health potion regardless of pool order', () => {
      const p1 = makeParticipant({
        playerId: 'p1',
        hp: 100, maxHp: 500,
        template: [{ actionId: 'use_hp_potion', sortOrder: 0 }],
        availablePotions: [
          makePotion({ name: 'Minor Health Potion', healAmount: 50, templateId: 'minor-hp' }),
          makePotion({ name: 'Greater Health Potion', healAmount: 200, templateId: 'greater-hp' }),
        ],
        activeEffects: [],
      });
      const mob1 = makeMob({
        id: 'mob1',
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysMissRng,
      );

      expect(result.participantResults[0].potionsConsumed[0]).toMatchObject({
        name: 'Greater Health Potion',
        templateId: 'greater-hp',
        healAmount: 200,
      });
      expect(result.participantResults[0].hpAfter).toBe(300);
    });

    it('use_hp_potion with potion sickness active does not heal or consume', () => {
      const potion = makePotion({ healAmount: 40 });
      const p1 = makeParticipant({
        playerId: 'p1',
        hp: 50, maxHp: 100,
        template: [{ actionId: 'use_hp_potion', sortOrder: 0 }],
        availablePotions: [potion],
        activeEffects: [{
          name: 'Potion Sickness',
          stat: 'potionSickness',
          modifier: 0,
          roundsRemaining: 3,
        }],
      });
      const mob1 = makeMob({
        id: 'mob1',
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysMissRng,
      );

      const pr = result.participantResults[0];
      // HP should not change (no heal)
      expect(pr.healingDone).toBe(0);
      // Potion should NOT be consumed
      expect(pr.potionsConsumed).toHaveLength(0);
      expect(result.allPotionsConsumed).toHaveLength(0);
      // Potion was not removed from the pool
      expect(p1.availablePotions).toHaveLength(1);
    });

    it('use_hp_potion with no matching potions does nothing', () => {
      const staminaPotion = makePotion({ potionType: 'stamina', name: 'Stamina Potion', templateId: 'potion-stam-1' });
      const p1 = makeParticipant({
        playerId: 'p1',
        hp: 50, maxHp: 100,
        template: [{ actionId: 'use_hp_potion', sortOrder: 0 }],
        availablePotions: [staminaPotion], // has stamina potion, but action wants HP
        activeEffects: [],
      });
      const mob1 = makeMob({
        id: 'mob1',
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysMissRng,
      );

      const pr = result.participantResults[0];
      expect(pr.healingDone).toBe(0);
      expect(pr.potionsConsumed).toHaveLength(0);
      expect(result.allPotionsConsumed).toHaveLength(0);
    });

    it('potion sickness ticks down across rounds', () => {
      // Round 1: Player uses potion, gets sickness
      const potion = makePotion({ healAmount: 40 });
      const p1 = makeParticipant({
        playerId: 'p1',
        hp: 50, maxHp: 100,
        template: [{ actionId: 'use_hp_potion', sortOrder: 0 }],
        availablePotions: [potion],
        activeEffects: [],
      });
      const mob1 = makeMob({
        id: 'mob1',
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });

      const result1 = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1], roundNumber: 1 }),
        alwaysMissRng,
      );

      const pr1 = result1.participantResults[0];
      const sickness1 = pr1.activeEffectsAfter.find(e => e.stat === 'potionSickness');
      expect(sickness1).toBeDefined();
      const initialRounds = COMBAT_ACTION_CONSTANTS.POTION_SICKNESS_ROUNDS - 1;
      expect(sickness1!.roundsRemaining).toBe(initialRounds);

      // Round 2: Feed the effects back in — sickness should tick down
      const p1Round2 = makeParticipant({
        playerId: 'p1',
        hp: pr1.hpAfter,
        maxHp: 100,
        stamina: pr1.staminaAfter,
        mana: pr1.manaAfter,
        template: [{ actionId: 'use_hp_potion', sortOrder: 0 }],
        availablePotions: [makePotion({ healAmount: 20 })], // another potion available
        activeEffects: pr1.activeEffectsAfter,
        templateRound: pr1.templateRoundAfter,
      });

      const result2 = resolveRaidRound(
        makeInput({ participants: [p1Round2], mobs: [mob1], roundNumber: 2 }),
        alwaysMissRng,
      );

      const pr2 = result2.participantResults[0];
      // Should NOT have consumed a potion (sickness blocks it)
      expect(pr2.potionsConsumed).toHaveLength(0);
      // Sickness should have ticked down by 1
      const sickness2 = pr2.activeEffectsAfter.find(e => e.stat === 'potionSickness');
      expect(sickness2).toBeDefined();
      expect(sickness2!.roundsRemaining).toBe(initialRounds - 1);
    });

    it('use_stamina_potion restores stamina', () => {
      const potion = makePotion({ potionType: 'stamina', name: 'Stamina Potion', templateId: 'potion-stam-1', healAmount: 30 });
      const p1 = makeParticipant({
        playerId: 'p1',
        stamina: 20, maxStamina: 100, staminaRegenPerRound: 0,
        template: [{ actionId: 'use_stamina_potion', sortOrder: 0 }],
        availablePotions: [potion],
        activeEffects: [],
      });
      const mob1 = makeMob({
        id: 'mob1',
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysMissRng,
      );

      const pr = result.participantResults[0];
      // Stamina should increase: 20 + 30 (potion) - 5 (use_potion cost) = 45
      expect(pr.staminaAfter).toBe(45);
      expect(pr.potionsConsumed).toHaveLength(1);
    });

    it('use_stamina_potion works from zero stamina and pays its cost from the restored stamina', () => {
      const potion = makePotion({ potionType: 'stamina', name: 'Stamina Potion', templateId: 'potion-stam-1', healAmount: 30 });
      const p1 = makeParticipant({
        playerId: 'p1',
        stamina: 0, maxStamina: 100, staminaRegenPerRound: 0,
        template: [{ actionId: 'use_stamina_potion', sortOrder: 0 }],
        availablePotions: [potion],
        activeEffects: [],
      });
      const mob1 = makeMob({
        id: 'mob1',
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysMissRng,
      );

      const pr = result.participantResults[0];
      expect(pr.wasExhausted).toBe(false);
      expect(pr.staminaAfter).toBe(30 - COMBAT_ACTION_CONSTANTS.USE_POTION_STAMINA);
      expect(pr.potionsConsumed).toHaveLength(1);
    });

    it('hp potion does not overheal past maxHp (cap)', () => {
      const potion = makePotion({ healAmount: 80 });
      const p1 = makeParticipant({
        playerId: 'p1',
        hp: 80, maxHp: 100,
        template: [{ actionId: 'use_hp_potion', sortOrder: 0 }],
        availablePotions: [potion],
        activeEffects: [],
      });
      const mob1 = makeMob({
        id: 'mob1',
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysMissRng,
      );

      const pr = result.participantResults[0];
      // Should cap at maxHp, not 160
      expect(pr.hpAfter).toBe(100);
      expect(pr.healingDone).toBe(20); // only healed 20 (100 - 80)
    });
  });

  describe('cleanse potion in raid', () => {
    it('use_cleanse_potion removes stat debuffs and magic DoTs, consumes potion, applies sickness', () => {
      const cleansePotion = makePotion({
        potionType: 'cleanse', name: 'Cleansing Potion', templateId: 'potion-cleanse-1',
        healAmount: 0, buffValue: 1,
      });
      const p1 = makeParticipant({
        playerId: 'p1',
        hp: 60, maxHp: 100,
        template: [{ actionId: 'use_cleanse_potion', sortOrder: 0 }],
        availablePotions: [cleansePotion],
        activeEffects: [
          { name: 'Wither', stat: 'defence', modifier: -5, roundsRemaining: 3 },
          { name: 'Poison', stat: 'dot', modifier: 0, roundsRemaining: 4, damagePerRound: 8, dotDamageType: 'magic' as const },
        ],
      });
      const mob1 = makeMob({
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysHitRng,
      );

      const pr = result.participantResults[0];
      // Potion consumed
      expect(pr.potionsConsumed).toHaveLength(1);
      expect(pr.potionsConsumed[0].templateId).toBe('potion-cleanse-1');
      expect(result.allPotionsConsumed).toHaveLength(1);
      // Sickness applied
      const sickness = pr.activeEffectsAfter.find(e => e.stat === 'potionSickness');
      expect(sickness).toBeDefined();
      // Debuffs removed
      const wither = pr.activeEffectsAfter.find(e => e.name === 'Wither');
      expect(wither).toBeUndefined();
      // Magic DoT removed (buffValue=1 clears 1 worst group)
      const poison = pr.activeEffectsAfter.find(e => e.name === 'Poison');
      expect(poison).toBeUndefined();
    });

    it('use_cleanse_potion with no debuffs does nothing, no potion consumed', () => {
      const cleansePotion = makePotion({
        potionType: 'cleanse', name: 'Cleansing Potion', templateId: 'potion-cleanse-1',
        healAmount: 0, buffValue: 1,
      });
      const p1 = makeParticipant({
        playerId: 'p1',
        hp: 100, maxHp: 100,
        template: [{ actionId: 'use_cleanse_potion', sortOrder: 0 }],
        availablePotions: [cleansePotion],
        activeEffects: [],
      });
      const mob1 = makeMob({
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysHitRng,
      );

      expect(result.allPotionsConsumed).toHaveLength(0);
      const pr = result.participantResults[0];
      expect(pr.potionsConsumed).toHaveLength(0);
      const sickness = pr.activeEffectsAfter.find(e => e.stat === 'potionSickness');
      expect(sickness).toBeUndefined();
    });
  });

  describe('buff potion in raid', () => {
    it('use_elixir_of_power applies attack buff, consumes potion, applies sickness', () => {
      const buffPotion = makePotion({
        potionType: 'buff_attack', name: 'Elixir of Power', templateId: 'potion-buff-atk-1',
        healAmount: 0, buffValue: 15, buffDuration: 5,
      });
      const p1 = makeParticipant({
        playerId: 'p1',
        template: [{ actionId: 'use_elixir_of_power', sortOrder: 0 }],
        availablePotions: [buffPotion],
      });
      const mob1 = makeMob({
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysHitRng,
      );

      const pr = result.participantResults[0];
      expect(pr.potionsConsumed).toHaveLength(1);
      expect(pr.potionsConsumed[0].templateId).toBe('potion-buff-atk-1');
      // Buff applied
      const buff = pr.activeEffectsAfter.find(e => e.stat === 'attackPercent');
      expect(buff).toBeDefined();
      expect(buff!.modifier).toBe(15);
      expect(buff!.roundsRemaining).toBeGreaterThan(0);
      // Sickness applied
      const sickness = pr.activeEffectsAfter.find(e => e.stat === 'potionSickness');
      expect(sickness).toBeDefined();
    });

    it('use_resist_potion applies defence + magicDefence buffs', () => {
      const resistPotion = makePotion({
        potionType: 'buff_defence', name: 'Resist Potion', templateId: 'potion-resist-1',
        healAmount: 0, buffValue: 10, buffDuration: 5,
      });
      const p1 = makeParticipant({
        playerId: 'p1',
        template: [{ actionId: 'use_resist_potion', sortOrder: 0 }],
        availablePotions: [resistPotion],
      });
      const mob1 = makeMob({
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysHitRng,
      );

      const pr = result.participantResults[0];
      expect(pr.potionsConsumed).toHaveLength(1);
      const defBuff = pr.activeEffectsAfter.find(e => e.stat === 'defence' && e.modifier > 0);
      expect(defBuff).toBeDefined();
      expect(defBuff!.modifier).toBe(10);
      const mdefBuff = pr.activeEffectsAfter.find(e => e.stat === 'magicDefence' && e.modifier > 0);
      expect(mdefBuff).toBeDefined();
      expect(mdefBuff!.modifier).toBe(10);
    });
  });

  describe('potion fallback to alternate action', () => {
    it('falls back to else-branch attack when potion sickness blocks HP potion', () => {
      const potion = makePotion({ healAmount: 40 });
      const p1 = makeParticipant({
        playerId: 'p1',
        hp: 40, maxHp: 100,
        template: [{
          actionId: 'normal_attack', sortOrder: 0,
          condition: { type: 'resource_below', resource: 'hp', threshold: 50 },
          thenActionId: 'use_hp_potion',
        }],
        availablePotions: [potion],
        activeEffects: [
          { name: 'Potion Sickness', stat: 'potionSickness', modifier: 0, roundsRemaining: 2 },
        ],
      });
      const mob1 = makeMob({
        hp: 200, maxHp: 200,
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysHitRng,
      );

      const pr = result.participantResults[0];
      // Should NOT have consumed a potion
      expect(pr.potionsConsumed).toHaveLength(0);
      // Should have dealt damage (fell back to normal_attack)
      expect(pr.damageDealt).toBeGreaterThan(0);
      // HP should not have changed from healing (only mob damage if any)
      expect(pr.healingDone).toBe(0);
      // Attack should appear in round log
      const attackEntries = result.roundLog.phases.playerAttacks.filter(
        e => e.entryType === 'attack' && e.playerId === 'p1',
      );
      expect(attackEntries.length).toBeGreaterThan(0);
    });

    it('falls back to else-branch attack when no potions in inventory', () => {
      const p1 = makeParticipant({
        playerId: 'p1',
        hp: 40, maxHp: 100,
        template: [{
          actionId: 'normal_attack', sortOrder: 0,
          condition: { type: 'resource_below', resource: 'hp', threshold: 50 },
          thenActionId: 'use_hp_potion',
        }],
        availablePotions: [], // no potions
      });
      const mob1 = makeMob({
        hp: 200, maxHp: 200,
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysHitRng,
      );

      const pr = result.participantResults[0];
      expect(pr.potionsConsumed).toHaveLength(0);
      expect(pr.damageDealt).toBeGreaterThan(0);
    });

    it('does nothing (no fallback) when potion blocked and no conditional else branch', () => {
      const p1 = makeParticipant({
        playerId: 'p1',
        hp: 40, maxHp: 100,
        template: [{ actionId: 'use_hp_potion', sortOrder: 0 }], // unconditional potion, no else
        availablePotions: [],
      });
      const mob1 = makeMob({
        hp: 200, maxHp: 200,
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysHitRng,
      );

      const pr = result.participantResults[0];
      expect(pr.potionsConsumed).toHaveLength(0);
      expect(pr.damageDealt).toBe(0);
      expect(pr.healingDone).toBe(0);
    });
  });

  describe('rooted effect', () => {
    it('rooted participant is forced to defend', () => {
      const p1 = makeParticipant({
        playerId: 'p1',
        hp: 100, maxHp: 100,
        template: [{ actionId: 'normal_attack', sortOrder: 0 }],
        activeEffects: [{
          name: 'Rooted',
          stat: 'rooted',
          modifier: 0,
          roundsRemaining: 1,
        }],
      });
      const mob1 = makeMob({
        id: 'mob1',
        hp: 80, maxHp: 80,
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysHitRng,
      );

      const pr = result.participantResults[0];
      // Should have been forced to defend — no damage dealt
      expect(pr.actionId).toBe('defend');
      expect(pr.damageDealt).toBe(0);
      // Mob HP should be unchanged
      expect(result.mobsAfter[0].hp).toBe(80);
      // Rooted effect should be consumed (ticked down, roundsRemaining was 1 → 0 → removed)
      const rootedAfter = pr.activeEffectsAfter.find(e => e.stat === 'rooted');
      expect(rootedAfter).toBeUndefined();
    });

    it('non-rooted participant attacks normally', () => {
      const p1 = makeParticipant({
        playerId: 'p1',
        hp: 100, maxHp: 100,
        template: [{ actionId: 'normal_attack', sortOrder: 0 }],
        activeEffects: [],
      });
      const mob1 = makeMob({
        id: 'mob1',
        hp: 80, maxHp: 80,
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysHitRng,
      );

      const pr = result.participantResults[0];
      expect(pr.actionId).toBe('normal_attack');
      expect(pr.damageDealt).toBeGreaterThan(0);
    });
  });

  describe('boss_rally', () => {
    it('buffs all alive mobs, not just the caster', () => {
      const p1 = makeParticipant({ playerId: 'p1' });
      const rallyMob = makeMob({
        id: 'rally-mob',
        hp: 80, maxHp: 80,
        actionTemplate: [{ actionId: 'boss_rally', targetMode: 'single_target' }],
        activeEffects: [],
      });
      const allyMob1 = makeMob({
        id: 'ally-mob-1',
        hp: 60, maxHp: 60,
        actionTemplate: [{ actionId: 'boss_physical_attack', targetMode: 'single_target' }],
        activeEffects: [],
      });
      const allyMob2 = makeMob({
        id: 'ally-mob-2',
        hp: 50, maxHp: 50,
        actionTemplate: [{ actionId: 'boss_physical_attack', targetMode: 'single_target' }],
        activeEffects: [],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [rallyMob, allyMob1, allyMob2] }),
        alwaysHitRng,
      );

      // All 3 alive mobs should have the Rallied effect
      // Duration is 3 but end-of-round ticks it down by 1, so expect 2
      expect(result.mobsAfter.length).toBe(3);
      for (const mob of result.mobsAfter) {
        const rallied = mob.activeEffects.find(e => e.name === 'Rallied');
        expect(rallied, `mob ${mob.id} should have Rallied effect`).toBeDefined();
        expect(rallied!.stat).toBe('attack');
        expect(rallied!.modifier).toBe(8);
        expect(rallied!.roundsRemaining).toBe(2);
      }
    });

    it('does not buff dead mobs', () => {
      const p1 = makeParticipant({ playerId: 'p1' });
      const rallyMob = makeMob({
        id: 'rally-mob',
        hp: 80, maxHp: 80,
        actionTemplate: [{ actionId: 'boss_rally', targetMode: 'single_target' }],
        activeEffects: [],
      });
      const deadMob = makeMob({
        id: 'dead-mob',
        hp: 0, maxHp: 60,
        actionTemplate: [{ actionId: 'boss_physical_attack', targetMode: 'single_target' }],
        activeEffects: [],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [rallyMob, deadMob] }),
        alwaysHitRng,
      );

      // Only the alive mob should be in mobsAfter (dead mobs are filtered out)
      expect(result.mobsAfter.length).toBe(1);
      const aliveMob = result.mobsAfter.find(m => m.id === 'rally-mob')!;
      expect(aliveMob.activeEffects.find(e => e.name === 'Rallied')).toBeDefined();

      // Dead mob is not included in mobsAfter
      expect(result.mobsAfter.find(m => m.id === 'dead-mob')).toBeUndefined();
    });
  });

  describe('player DoT effects', () => {
    it('player takes damage from DoT effect each round', () => {
      const p1 = makeParticipant({
        playerId: 'p1',
        hp: 100, maxHp: 100,
        stats: makeStats({ magicDefence: 3 }),
        template: [{ actionId: 'defend', sortOrder: 0 }],
        activeEffects: [{
          name: 'Poison',
          stat: 'poison',
          modifier: 0,
          roundsRemaining: 3,
          damagePerRound: 10,
          dotDamageType: 'magic',
        }],
      });
      const mob1 = makeMob({
        id: 'mob1',
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysMissRng,
      );

      const pr = result.participantResults[0];
      // DoT: floor(10 * (1 - 3/103)) = 9 damage (diminishing returns)
      expect(pr.damageTaken).toBe(9);
      expect(pr.hpAfter).toBe(91);
    });

    it('stacking DoTs accumulate damage', () => {
      const p1 = makeParticipant({
        playerId: 'p1',
        hp: 100, maxHp: 100,
        stats: makeStats({ magicDefence: 2 }),
        template: [{ actionId: 'defend', sortOrder: 0 }],
        activeEffects: [
          {
            name: 'Poison 1',
            stat: 'poison',
            modifier: 0,
            roundsRemaining: 3,
            damagePerRound: 5,
            dotDamageType: 'magic',
          },
          {
            name: 'Poison 2',
            stat: 'poison',
            modifier: 0,
            roundsRemaining: 2,
            damagePerRound: 5,
            dotDamageType: 'magic',
          },
        ],
      });
      const mob1 = makeMob({
        id: 'mob1',
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysMissRng,
      );

      const pr = result.participantResults[0];
      // Each DoT: floor(5 * (1 - 2/102)) = 4 damage, two stacks = 8 total (diminishing returns)
      expect(pr.damageTaken).toBe(8);
      expect(pr.hpAfter).toBe(92);
    });

    it('physical DoT uses physical defence', () => {
      const p1 = makeParticipant({
        playerId: 'p1',
        hp: 100, maxHp: 100,
        stats: makeStats({ defence: 4, magicDefence: 0 }),
        template: [{ actionId: 'defend', sortOrder: 0 }],
        activeEffects: [{
          name: 'Bleed',
          stat: 'bleed',
          modifier: 0,
          roundsRemaining: 2,
          damagePerRound: 8,
          dotDamageType: 'physical',
        }],
      });
      const mob1 = makeMob({
        id: 'mob1',
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysMissRng,
      );

      const pr = result.participantResults[0];
      // floor(8 * (1 - 4/104)) = 7 damage (diminishing returns)
      expect(pr.damageTaken).toBe(7);
      expect(pr.hpAfter).toBe(93);
    });
  });

  describe('mark for death + execution strike', () => {
    it('execution_strike deals 3x damage to marked target', () => {
      const p1 = makeParticipant({
        playerId: 'p1',
        hp: 500, maxHp: 500,
        template: [{ actionId: 'defend', sortOrder: 0 }],
        activeEffects: [{
          name: 'Marked for Death',
          stat: 'marked_for_death',
          modifier: 0,
          roundsRemaining: 2,
        }],
      });
      const mob1 = makeMob({
        id: 'mob1',
        stats: makeStats({ damageMin: 20, damageMax: 20 }),
        actionTemplate: [{ actionId: 'boss_execution_strike', targetMode: 'single_target' }],
      });

      const resultMarked = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysHitRng,
      );

      // Same setup without the mark
      const p2 = makeParticipant({
        playerId: 'p1',
        hp: 500, maxHp: 500,
        template: [{ actionId: 'defend', sortOrder: 0 }],
        activeEffects: [],
      });
      const mob2 = makeMob({
        id: 'mob1',
        stats: makeStats({ damageMin: 20, damageMax: 20 }),
        actionTemplate: [{ actionId: 'boss_execution_strike', targetMode: 'single_target' }],
      });

      const resultUnmarked = resolveRaidRound(
        makeInput({ participants: [p2], mobs: [mob2] }),
        alwaysHitRng,
      );

      const markedDmg = resultMarked.participantResults[0].damageTaken;
      const unmarkedDmg = resultUnmarked.participantResults[0].damageTaken;

      // 3x multiplier applies to base damage BEFORE diminishing-returns defence,
      // so marked damage is approximately 3x unmarked (floor rounding can vary slightly)
      expect(markedDmg).toBeGreaterThanOrEqual(unmarkedDmg * 3);
      expect(markedDmg).toBeGreaterThan(0);
    });

    it('execution_strike deals normal damage without mark', () => {
      const p1 = makeParticipant({
        playerId: 'p1',
        hp: 500, maxHp: 500,
        template: [{ actionId: 'defend', sortOrder: 0 }],
        activeEffects: [],
      });
      const mob1 = makeMob({
        id: 'mob1',
        stats: makeStats({ damageMin: 20, damageMax: 20 }),
        actionTemplate: [{ actionId: 'boss_execution_strike', targetMode: 'single_target' }],
      });

      // Compare with a normal boss_physical_attack using same stats
      const mob2 = makeMob({
        id: 'mob2',
        stats: makeStats({ damageMin: 20, damageMax: 20 }),
        actionTemplate: [{ actionId: 'boss_physical_attack', targetMode: 'single_target' }],
      });

      const resultExec = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob1] }),
        alwaysHitRng,
      );
      const resultNormal = resolveRaidRound(
        makeInput({ participants: [{ ...p1 }], mobs: [mob2] }),
        alwaysHitRng,
      );

      // Execution strike has 5.0 multiplier vs physical_attack 1.0 multiplier
      // Without mark, no 3x bonus — just the base multiplier difference
      expect(resultExec.participantResults[0].damageTaken).toBeGreaterThan(
        resultNormal.participantResults[0].damageTaken,
      );
    });
  });

  describe('boss_summon_adds', () => {
    it('spawns new mobs from summon pool', () => {
      const boss = makeMob({
        id: 'boss1',
        name: 'Necromancer',
        hp: 200, maxHp: 200,
        actionTemplate: [{ actionId: 'boss_summon_adds', targetMode: 'aoe' }],
      });
      // Provide 3 templates so pool can support full 2-3 spawn count
      const summonTemplates = [
        makeMob({ id: 'template-skeleton-1', name: 'Skeleton', hp: 40, maxHp: 40 }),
        makeMob({ id: 'template-skeleton-2', name: 'Skeleton', hp: 40, maxHp: 40 }),
        makeMob({ id: 'template-skeleton-3', name: 'Skeleton', hp: 40, maxHp: 40 }),
      ];

      const result = resolveRaidRound(
        makeInput({
          mobs: [boss],
          roundNumber: 1,
          summonPool: summonTemplates,
        }),
        alwaysHitRng,
      );

      // Original boss + 2-3 spawned mobs
      expect(result.mobsAfter.length).toBeGreaterThanOrEqual(3); // 1 boss + 2 adds minimum
      expect(result.mobsAfter.length).toBeLessThanOrEqual(4);    // 1 boss + 3 adds maximum

      // Spawned mobs have unique IDs with the summon pattern
      const spawned = result.mobsAfter.filter(m => m.id.startsWith('mob-summon-'));
      expect(spawned.length).toBeGreaterThanOrEqual(2);
      expect(spawned.length).toBeLessThanOrEqual(3);

      // Each spawned mob has full HP and the template name
      for (const s of spawned) {
        expect(s.hp).toBe(40);
        expect(s.maxHp).toBe(40);
        expect(s.name).toBe('Skeleton');
        expect(s.activeEffects).toEqual([]);
      }

      // All spawned IDs are unique
      const ids = spawned.map(m => m.id);
      expect(new Set(ids).size).toBe(ids.length);

      // Mob action log contains the summon entry
      const summonLog = result.roundLog.phases.mobActions.find(
        a => a.actionId === 'boss_summon_adds',
      );
      expect(summonLog).toBeDefined();
      expect(summonLog!.mobId).toBe('boss1');
      expect(summonLog!.targets).toEqual([]);
    });

    it('does nothing when summon pool is empty', () => {
      const boss = makeMob({
        id: 'boss1',
        name: 'Necromancer',
        hp: 200, maxHp: 200,
        actionTemplate: [{ actionId: 'boss_summon_adds', targetMode: 'aoe' }],
      });

      const result = resolveRaidRound(
        makeInput({
          mobs: [boss],
          roundNumber: 1,
          summonPool: [],
        }),
        alwaysHitRng,
      );

      // Only the original boss remains, no crash, no spawned mobs
      expect(result.mobsAfter.length).toBe(1);
      expect(result.mobsAfter[0].id).toBe('boss1');
      const spawned = result.mobsAfter.filter(m => m.id.startsWith('mob-summon-'));
      expect(spawned.length).toBe(0);
    });

    it('does nothing when summon pool is undefined', () => {
      const boss = makeMob({
        id: 'boss1',
        name: 'Necromancer',
        hp: 200, maxHp: 200,
        actionTemplate: [{ actionId: 'boss_summon_adds', targetMode: 'aoe' }],
      });

      const result = resolveRaidRound(
        makeInput({
          mobs: [boss],
          roundNumber: 1,
          // No summonPool provided
        }),
        alwaysHitRng,
      );

      expect(result.mobsAfter.length).toBe(1);
      expect(result.mobsAfter[0].id).toBe('boss1');
    });

    it('spawned mobs do not act in the round they are summoned', () => {
      // Boss summons, then the adds should NOT attack this round
      const boss = makeMob({
        id: 'boss1',
        name: 'Necromancer',
        hp: 200, maxHp: 200,
        actionTemplate: [{ actionId: 'boss_summon_adds', targetMode: 'aoe' }],
      });
      const summonTemplate = makeMob({
        id: 'template-skeleton',
        name: 'Skeleton',
        hp: 40, maxHp: 40,
        stats: makeStats({ damageMin: 20, damageMax: 20 }),
        actionTemplate: [{ actionId: 'boss_physical_attack', targetMode: 'single_target' }],
      });
      const player = makeParticipant({ hp: 100, maxHp: 100 });

      const result = resolveRaidRound(
        makeInput({
          mobs: [boss],
          participants: [player],
          roundNumber: 1,
          summonPool: [summonTemplate],
        }),
        alwaysHitRng,
      );

      // The mob action log should only have the summon action, no skeleton attacks
      const skeletonAttacks = result.roundLog.phases.mobActions.filter(
        a => a.mobName === 'Skeleton',
      );
      expect(skeletonAttacks.length).toBe(0);

      // Player should take 0 damage (boss only summons, doesn't attack)
      expect(result.participantResults[0].damageTaken).toBe(0);
    });

    it('kill count does not go negative when mobs are summoned', () => {
      const boss = makeMob({
        id: 'boss1',
        name: 'Necromancer',
        hp: 200, maxHp: 200,
        actionTemplate: [{ actionId: 'boss_summon_adds', targetMode: 'aoe' }],
      });
      const summonTemplate = makeMob({
        id: 'template-skeleton',
        name: 'Skeleton',
        hp: 40, maxHp: 40,
      });

      const result = resolveRaidRound(
        makeInput({
          mobs: [boss],
          roundNumber: 1,
          summonPool: [summonTemplate],
        }),
        alwaysHitRng,
      );

      // mobsKilled in the outcome should never be negative
      expect(result.roundLog.phases.outcome.mobsKilled).toBeGreaterThanOrEqual(0);
    });

    it('total summons are capped at 8 across the fight', () => {
      // Start with a boss + 6 existing summons
      const boss = makeMob({
        id: 'boss1',
        name: 'Necromancer',
        hp: 200, maxHp: 200,
        actionTemplate: [{ actionId: 'boss_summon_adds', targetMode: 'aoe' }],
      });
      const existingSummons = Array.from({ length: 6 }, (_, i) => makeMob({
        id: `mob-summon-prev-${i}`,
        name: 'Skeleton',
        hp: 40, maxHp: 40,
      }));
      const summonTemplate = makeMob({
        id: 'template-skeleton',
        name: 'Skeleton',
        hp: 40, maxHp: 40,
      });

      const result = resolveRaidRound(
        makeInput({
          mobs: [boss, ...existingSummons],
          roundNumber: 1,
          summonPool: [summonTemplate],
        }),
        alwaysHitRng,
      );

      // Should have at most 8 summons total (6 existing + 2 new max)
      const allSummons = result.mobsAfter.filter(m => m.id.startsWith('mob-summon-'));
      expect(allSummons.length).toBeLessThanOrEqual(8);
    });
  });

  // --- Issue 1+3: Effect propagation and stat modification ---

  describe('mob debuff effects applied to players', () => {
    it('boss_wither (AoE -8 defence) is applied to all players and persists in activeEffectsAfter', () => {
      const p1 = makeParticipant({ playerId: 'p1', hp: 200, maxHp: 200 });
      const p2 = makeParticipant({ playerId: 'p2', hp: 200, maxHp: 200 });
      const mob = makeMob({
        id: 'boss1', hp: 500, maxHp: 500,
        actionTemplate: [{ actionId: 'boss_wither', targetMode: 'aoe' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1, p2], mobs: [mob], roundNumber: 1 }),
        alwaysHitRng,
      );

      // Both players should have the Withered effect
      for (const pr of result.participantResults) {
        const wither = pr.activeEffectsAfter.find(e => e.stat === 'defence' && e.name === 'Withered');
        expect(wither).toBeDefined();
        expect(wither!.modifier).toBe(-8);
        // Duration 3, ticked once = 2 remaining
        expect(wither!.roundsRemaining).toBe(2);
      }
    });

    it('boss_mark_for_death is applied by mob action and persists in activeEffectsAfter', () => {
      const p1 = makeParticipant({ playerId: 'p1', hp: 200, maxHp: 200 });
      const mob = makeMob({
        id: 'boss1', hp: 500, maxHp: 500,
        actionTemplate: [{ actionId: 'boss_mark_for_death', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob], roundNumber: 1 }),
        alwaysHitRng,
      );

      const mark = result.participantResults[0].activeEffectsAfter.find(e => e.stat === 'marked_for_death');
      expect(mark).toBeDefined();
      // Duration 2, ticked once = 1 remaining
      expect(mark!.roundsRemaining).toBe(1);
    });

    it('boss_root effect is applied by mob action', () => {
      const p1 = makeParticipant({ playerId: 'p1', hp: 200, maxHp: 200 });
      const mob = makeMob({
        id: 'boss1', hp: 500, maxHp: 500,
        actionTemplate: [{ actionId: 'boss_root', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob], roundNumber: 1 }),
        alwaysHitRng,
      );

      // Root has duration=2, ticked to 1 this round, persists to force defend next round
      const root = result.participantResults[0].activeEffectsAfter.find(e => e.stat === 'rooted');
      expect(root).toBeDefined();
      expect(root!.roundsRemaining).toBe(1);
    });

    it('boss_poison_spray applies DoT effect to players', () => {
      const p1 = makeParticipant({ playerId: 'p1', hp: 200, maxHp: 200 });
      const p2 = makeParticipant({ playerId: 'p2', hp: 200, maxHp: 200 });
      const mob = makeMob({
        id: 'boss1', hp: 500, maxHp: 500,
        actionTemplate: [{ actionId: 'boss_poison_spray', targetMode: 'aoe' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p1, p2], mobs: [mob], roundNumber: 1 }),
        alwaysHitRng,
      );

      for (const pr of result.participantResults) {
        const poison = pr.activeEffectsAfter.find(e => e.name === 'Poisoned');
        expect(poison).toBeDefined();
        expect(poison!.damagePerRound).toBe(5);
        expect(poison!.dotDamageType).toBe('magic');
        // Duration 5, ticked once = 4 remaining
        expect(poison!.roundsRemaining).toBe(4);
      }
    });

    it('poison DoT deals damage during effect tick phase', () => {
      // Round 1: apply poison. Round 2: poison should tick and deal damage.
      const p1 = makeParticipant({ playerId: 'p1', hp: 200, maxHp: 200 });
      const mob = makeMob({
        id: 'boss1', hp: 500, maxHp: 500,
        actionTemplate: [
          { actionId: 'boss_poison_spray', targetMode: 'aoe' },
          { actionId: 'boss_physical_attack', targetMode: 'single_target' },
        ],
      });

      // Round 1: poison is applied
      const r1 = resolveRaidRound(
        makeInput({ participants: [p1], mobs: [mob], roundNumber: 1 }),
        alwaysHitRng,
      );

      const poisonEffect = r1.participantResults[0].activeEffectsAfter.find(e => e.name === 'Poisoned');
      expect(poisonEffect).toBeDefined();

      // Round 2: pass the effects from round 1, poison should tick
      const p1r2 = makeParticipant({
        playerId: 'p1',
        hp: r1.participantResults[0].hpAfter,
        maxHp: 200,
        activeEffects: r1.participantResults[0].activeEffectsAfter,
      });
      const r2 = resolveRaidRound(
        makeInput({
          participants: [p1r2],
          mobs: [{ ...mob, hp: r1.mobsAfter[0]?.hp ?? mob.hp, activeEffects: r1.mobsAfter[0]?.activeEffects ?? [] }],
          roundNumber: 2,
        }),
        alwaysHitRng,
      );

      // Player should have taken DoT damage from poison in round 2
      // The poison DoT (5) minus magicDefence (3) = 2 damage from DoT
      expect(r2.participantResults[0].damageTaken).toBeGreaterThan(0);
    });
  });

  describe('effect-modified stats in damage calculations', () => {
    it('boss_wither reduces effective defence so mob deals more damage', () => {
      // Without wither: mob deals floor(10 * (1 - 5/105)) = 9 damage
      // With wither (-8): effective defence = max(0, 5-8) = 0, mob deals full 10 damage
      const p1NoWither = makeParticipant({ playerId: 'p1', hp: 200, maxHp: 200, stats: makeStats({ defence: 5 }) });
      const mobA = makeMob({
        id: 'boss1', hp: 500, maxHp: 500,
        actionTemplate: [{ actionId: 'boss_physical_attack', targetMode: 'single_target' }],
      });
      const rNoWither = resolveRaidRound(
        makeInput({ participants: [p1NoWither], mobs: [mobA], roundNumber: 1 }),
        alwaysHitRng,
      );

      const p1Withered = makeParticipant({
        playerId: 'p1', hp: 200, maxHp: 200,
        stats: makeStats({ defence: 5 }),
        activeEffects: [{
          name: 'Withered', stat: 'defence', modifier: -8, roundsRemaining: 3,
        }],
      });
      const mobB = makeMob({
        id: 'boss1', hp: 500, maxHp: 500,
        actionTemplate: [{ actionId: 'boss_physical_attack', targetMode: 'single_target' }],
      });
      const rWithered = resolveRaidRound(
        makeInput({ participants: [p1Withered], mobs: [mobB], roundNumber: 1 }),
        alwaysHitRng,
      );

      // Withered player should take more damage from mob attacks
      expect(rWithered.participantResults[0].damageTaken).toBeGreaterThan(
        rNoWither.participantResults[0].damageTaken,
      );
    });

    it('boss_rally +8 attack modifier increases mob damage', () => {
      // Without rally: mob deals floor(10 * (1 - 5/105)) = 9
      // With rally (+8 attack): mob deals floor((10 + 8) * (1 - 5/105)) = 17
      const pNoRally = makeParticipant({ playerId: 'p1', hp: 200, maxHp: 200 });
      const mobNoRally = makeMob({
        id: 'boss1', hp: 500, maxHp: 500,
        actionTemplate: [{ actionId: 'boss_physical_attack', targetMode: 'single_target' }],
        activeEffects: [],
      });
      const rNoRally = resolveRaidRound(
        makeInput({ participants: [pNoRally], mobs: [mobNoRally], roundNumber: 1 }),
        alwaysHitRng,
      );

      const pWithRally = makeParticipant({ playerId: 'p1', hp: 200, maxHp: 200 });
      const mobWithRally = makeMob({
        id: 'boss1', hp: 500, maxHp: 500,
        actionTemplate: [{ actionId: 'boss_physical_attack', targetMode: 'single_target' }],
        activeEffects: [{
          name: 'Rallied', stat: 'attack', modifier: 8, roundsRemaining: 3,
        }],
      });
      const rWithRally = resolveRaidRound(
        makeInput({ participants: [pWithRally], mobs: [mobWithRally], roundNumber: 1 }),
        alwaysHitRng,
      );

      // Rallied mob should deal more damage
      const dmgNoRally = rNoRally.participantResults[0].damageTaken;
      const dmgWithRally = rWithRally.participantResults[0].damageTaken;
      expect(dmgWithRally).toBe(dmgNoRally + 8);
    });

    it('attackPercent debuffs reduce mob outgoing damage', () => {
      const player = makeParticipant({
        playerId: 'p1',
        hp: 200,
        maxHp: 200,
        stats: makeStats({ defence: 0 }),
      });
      const mob = makeMob({
        id: 'boss1',
        hp: 500,
        maxHp: 500,
        stats: makeStats({ damageMin: 20, damageMax: 20 }),
        actionTemplate: [{ actionId: 'boss_physical_attack', targetMode: 'single_target' }],
        activeEffects: [{
          name: 'Enfeeble',
          stat: 'attackPercent',
          modifier: -0.35,
          roundsRemaining: 3,
        }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [player], mobs: [mob], roundNumber: 1 }),
        alwaysHitRng,
      );

      expect(result.participantResults[0].damageTaken).toBe(13);
    });

    it('mob defence debuff from player increases player damage', () => {
      // Player applies a debuff that lowers mob defence, then next round deals more damage
      const mob = makeMob({
        id: 'mob1', hp: 500, maxHp: 500,
        stats: makeStats({ defence: 10, dodge: 3, damageMin: 10, damageMax: 15 }),
        activeEffects: [],
      });

      // Baseline: player hits mob with defence 10
      const p1Base = makeParticipant({ playerId: 'p1', stats: makeStats({ damageMin: 20, damageMax: 20 }) });
      const rBase = resolveRaidRound(
        makeInput({ participants: [p1Base], mobs: [{ ...mob }], roundNumber: 1 }),
        alwaysHitRng,
      );
      const baseDamage = rBase.participantResults[0].damageDealt;

      // With debuffed mob: mob has -8 defence from Withered effect
      const mobDebuffed = {
        ...mob,
        activeEffects: [{
          name: 'Withered', stat: 'defence', modifier: -8, roundsRemaining: 3,
        }],
      };
      const p1Debuff = makeParticipant({ playerId: 'p1', stats: makeStats({ damageMin: 20, damageMax: 20 }) });
      const rDebuff = resolveRaidRound(
        makeInput({ participants: [p1Debuff], mobs: [mobDebuffed], roundNumber: 1 }),
        alwaysHitRng,
      );
      const debuffDamage = rDebuff.participantResults[0].damageDealt;

      // Player should deal more damage against debuffed mob
      // Defence uses diminishing returns: reduction = def / (def + 100)
      // Base: 10/110 ≈ 9.1% reduction. Debuffed: 2/102 ≈ 2.0% reduction.
      expect(debuffDamage).toBeGreaterThan(baseDamage);
    });

    it('accuracy debuff (boss_smoke_bomb) reduces player hit chance', () => {
      // Mode-aware hit: resolveHitCheck uses pve_expedition curve.
      // High-dodge mob makes hit chance lower; accuracy debuff pushes it lower still.
      // We use a fixed rollHitChance between the two hit chances to prove the debuff matters.
      const highDodgeMob = makeMob({
        id: 'mob1', hp: 500, maxHp: 500,
        stats: makeStats({ dodge: 30, evasion: 0, damageMin: 5, damageMax: 5 }),
      });

      // Without debuff: accuracy=10, avoidScore=30 → compute hitChance via pve_expedition
      // We pick a roll value that sits between normal hitChance and debuffed hitChance
      const marginalRng: RaidRoundRng = {
        rollHitChance: () => 0.22,  // Just above pve_expedition minHitChance
        rollDamage: (min: number) => min,
        rollCrit: () => false,
      };

      const pNormal = makeParticipant({
        playerId: 'p1', hp: 200, maxHp: 200,
        stats: makeStats({ accuracy: 10, damageMin: 20, damageMax: 20 }),
        activeEffects: [],
      });
      const rNormal = resolveRaidRound(
        makeInput({ participants: [pNormal], mobs: [{ ...highDodgeMob }], roundNumber: 1 }),
        alwaysHitRng,
      );
      expect(rNormal.participantResults[0].damageDealt).toBeGreaterThan(0);

      // With accuracy debuff (-8): effective accuracy=2, avoidScore=30 → much lower hitChance
      // The marginal roll (0.22) should now exceed the debuffed hitChance → miss
      const pBlinded = makeParticipant({
        playerId: 'p1', hp: 200, maxHp: 200,
        stats: makeStats({ accuracy: 10, damageMin: 20, damageMax: 20 }),
        activeEffects: [{
          name: 'Blinded', stat: 'accuracy', modifier: -8, roundsRemaining: 2,
        }],
      });
      const rBlinded = resolveRaidRound(
        makeInput({ participants: [pBlinded], mobs: [{ ...highDodgeMob }], roundNumber: 1 }),
        marginalRng,
      );
      expect(rBlinded.participantResults[0].damageDealt).toBe(0);
    });
  });

  describe('mode-aware hit resolution (pve_expedition)', () => {
    it('uses pve_expedition curve constants by default', () => {
      // Verify the expedition curve exists and has expected shape
      const curve = HIT_CURVE_CONSTANTS.pve_expedition;
      expect(curve.minHitChance).toBe(0.20);
      expect(curve.maxHitChance).toBe(0.95);
      expect(curve.bias).toBe(3);
      expect(curve.exponent).toBe(1.8);
    });

    it('evasion tank viability: high-evasion mobs reduce player hit chance to curve floor', () => {
      // A mob with very high dodge+evasion should push hit chance down to minHitChance (0.20)
      const tankMob = makeMob({
        id: 'tank', hp: 500, maxHp: 500,
        stats: makeStats({ dodge: 50, evasion: 20, damageMin: 5, damageMax: 5 }),
      });
      const p = makeParticipant({
        playerId: 'p1', hp: 200, maxHp: 200,
        stats: makeStats({ accuracy: 10, damageMin: 20, damageMax: 20 }),
      });

      // Roll just above minHitChance floor → should miss
      const marginalMissRng: RaidRoundRng = {
        rollHitChance: () => 0.21,
        rollDamage: (min: number) => min,
        rollCrit: () => false,
      };
      const result = resolveRaidRound(
        makeInput({ participants: [p], mobs: [tankMob], roundNumber: 1 }),
        marginalMissRng,
      );
      expect(result.participantResults[0].damageDealt).toBe(0);

      // Verify computed hit chance is at the floor
      const breakdown = calculateHitChance('pve_expedition', 10, 70);
      expect(breakdown.hitChance).toBe(HIT_CURVE_CONSTANTS.pve_expedition.minHitChance);
    });

    it('non-immunity under focused pressure: even max evasion does not make mobs unhittable', () => {
      // Even against extreme evasion, minHitChance (0.20) ensures hits are possible
      const evadeMob = makeMob({
        id: 'evade', hp: 200, maxHp: 200,
        stats: makeStats({ dodge: 100, evasion: 100, damageMin: 5, damageMax: 5 }),
      });
      const p = makeParticipant({
        playerId: 'p1', hp: 200, maxHp: 200,
        stats: makeStats({ accuracy: 5, damageMin: 20, damageMax: 20 }),
      });

      // Roll below minHitChance → guaranteed hit even vs extreme evasion
      const luckyRng: RaidRoundRng = {
        rollHitChance: () => 0.19,
        rollDamage: (min: number) => min,
        rollCrit: () => false,
      };
      const result = resolveRaidRound(
        makeInput({ participants: [p], mobs: [evadeMob], roundNumber: 1 }),
        luckyRng,
      );
      expect(result.participantResults[0].damageDealt).toBeGreaterThan(0);
    });

    it('logs mode-aware hit breakdown fields', () => {
      const p = makeParticipant({ playerId: 'p1' });
      const mob = makeMob({ id: 'mob1' });
      const result = resolveRaidRound(
        makeInput({ participants: [p], mobs: [mob], roundNumber: 1 }),
        alwaysHitRng,
      );

      const attackEntry = result.roundLog.phases.playerAttacks.find(
        e => e.entryType === 'attack',
      );
      expect(attackEntry).toBeDefined();
      if (attackEntry && 'hitChance' in attackEntry) {
        expect(attackEntry.hitChance).toBeGreaterThan(0);
        expect(attackEntry.hitRollValue).toBeDefined();
        expect(attackEntry.attackerHitScore).toBeGreaterThan(0);
        expect(typeof attackEntry.defenderAvoidScore).toBe('number');
      }
    });

    it('alwaysHits action bypasses hit resolution in expedition combat', () => {
      // Create a custom action definition with alwaysHits
      const sniperAction: ActionDefinition = {
        ...BASE_ACTION_DEFINITIONS['normal_attack'],
        id: 'sniper_mark',
        name: 'Sniper Mark',
        alwaysHits: true,
      };

      const highEvadeMob = makeMob({
        id: 'mob1', hp: 200, maxHp: 200,
        stats: makeStats({ dodge: 100, evasion: 50, damageMin: 5, damageMax: 5 }),
      });
      const p = makeParticipant({
        playerId: 'p1', hp: 200, maxHp: 200,
        stats: makeStats({ accuracy: 1, damageMin: 20, damageMax: 20 }),
        template: [{ actionId: 'sniper_mark', sortOrder: 0 }],
        actionDefinitions: { ...BASE_ACTION_DEFINITIONS, sniper_mark: sniperAction },
      });

      // Even with alwaysMissRng, alwaysHits should force a hit
      const result = resolveRaidRound(
        makeInput({ participants: [p], mobs: [highEvadeMob], roundNumber: 1 }),
        alwaysMissRng,
      );
      expect(result.participantResults[0].damageDealt).toBeGreaterThan(0);
      expect(result.participantResults[0].hit).toBe(true);
    });

    it('alwaysApplies effect applies debuff even on miss', () => {
      const debuffAction: ActionDefinition = {
        ...BASE_ACTION_DEFINITIONS['normal_attack'],
        id: 'curse',
        name: 'Curse',
        effect: {
          name: 'Cursed',
          stat: 'defence',
          modifier: -5,
          duration: 3,
          isDebuff: true,
          alwaysApplies: true,
        },
      };

      const mob = makeMob({ id: 'mob1', hp: 200, maxHp: 200 });
      const p = makeParticipant({
        playerId: 'p1',
        template: [{ actionId: 'curse', sortOrder: 0 }],
        actionDefinitions: { ...BASE_ACTION_DEFINITIONS, curse: debuffAction },
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p], mobs: [mob], roundNumber: 1 }),
        alwaysMissRng,
      );
      // Attack missed
      expect(result.participantResults[0].hit).toBe(false);
      // But debuff still applied to mob
      const mobAfter = result.mobsAfter.find(m => m.id === 'mob1');
      expect(mobAfter).toBeDefined();
      const cursed = mobAfter!.activeEffects.find(e => e.stat === 'defence');
      expect(cursed).toBeDefined();
      expect(cursed!.modifier).toBe(-5);
    });

    it('expedition combat is distinct from boss mode', () => {
      // pve_expedition and pve_boss should produce different hit probabilities
      const expeditionChance = calculateHitChance('pve_expedition', 15, 20);
      const bossChance = calculateHitChance('pve_boss', 15, 20);
      expect(expeditionChance.hitChance).not.toBe(bossChance.hitChance);
      // Boss has higher minHitChance floor
      expect(HIT_CURVE_CONSTANTS.pve_boss.minHitChance).toBeGreaterThan(
        HIT_CURVE_CONSTANTS.pve_expedition.minHitChance,
      );
    });

    it('explicit combatMode override threads through resolution', () => {
      // Passing a different combatMode should change hit resolution behavior
      const mob = makeMob({
        id: 'mob1', hp: 200, maxHp: 200,
        stats: makeStats({ dodge: 25, evasion: 0 }),
      });
      const p = makeParticipant({
        playerId: 'p1',
        stats: makeStats({ accuracy: 8, damageMin: 20, damageMax: 20 }),
      });

      // Use a roll value that might hit under one mode but miss under another
      const borderlineRng: RaidRoundRng = {
        rollHitChance: () => 0.30,
        rollDamage: (min: number) => min,
        rollCrit: () => false,
      };

      const expeditionResult = resolveRaidRound(
        makeInput({ participants: [p], mobs: [{ ...mob }], roundNumber: 1 }),
        borderlineRng,
        'pve_expedition',
      );
      const bossResult = resolveRaidRound(
        makeInput({ participants: [p], mobs: [{ ...mob }], roundNumber: 1 }),
        borderlineRng,
        'pve_boss',
      );

      // The two modes have different curves, so outcomes may differ
      const expHit = expeditionResult.participantResults[0].damageDealt > 0;
      const bossHit = bossResult.participantResults[0].damageDealt > 0;
      // At minimum, boss has a higher minHitChance so if expedition misses, boss might still hit
      if (!expHit) {
        expect(bossHit).toBe(true);
      }
    });
  });

  describe('mob-vs-player hit resolution', () => {
    it('normal mob attack (boss_physical_attack) can be dodged by high-evasion player', () => {
      const mob = makeMob({
        id: 'mob1', hp: 200, maxHp: 200,
        stats: makeStats({ accuracy: 10, damageMin: 20, damageMax: 20 }),
        actionTemplate: [{ actionId: 'boss_physical_attack', targetMode: 'single_target' }],
      });
      const evasivePlayer = makeParticipant({
        playerId: 'p1', hp: 200, maxHp: 200,
        stats: makeStats({ dodge: 30, evasion: 20 }),
        template: [{ actionId: 'defend', sortOrder: 0 }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [evasivePlayer], mobs: [mob], roundNumber: 1 }),
        alwaysMissRng,
      );

      // Mob attack should be dodged
      expect(result.participantResults[0].damageTaken).toBe(0);
      const mobLog = result.roundLog.phases.mobActions[0];
      expect(mobLog.targets[0].dodged).toBe(true);
      expect(mobLog.targets[0].blocked).toBe(false);
    });

    it('normal mob attack hits when roll is below hitChance', () => {
      const mob = makeMob({
        id: 'mob1', hp: 200, maxHp: 200,
        stats: makeStats({ accuracy: 20, damageMin: 10, damageMax: 10 }),
        actionTemplate: [{ actionId: 'boss_physical_attack', targetMode: 'single_target' }],
      });
      const p = makeParticipant({
        playerId: 'p1', hp: 200, maxHp: 200,
        stats: makeStats({ dodge: 5, evasion: 0 }),
        template: [{ actionId: 'defend', sortOrder: 0 }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p], mobs: [mob], roundNumber: 1 }),
        alwaysHitRng,
      );

      expect(result.participantResults[0].damageTaken).toBeGreaterThan(0);
      const mobLog = result.roundLog.phases.mobActions[0];
      expect(mobLog.targets[0].dodged).toBe(false);
    });

    it('boss special (alwaysHits) cannot be dodged even by max-evasion player', () => {
      const mob = makeMob({
        id: 'mob1', hp: 200, maxHp: 200,
        stats: makeStats({ accuracy: 5, damageMin: 20, damageMax: 20 }),
        // boss_earthquake has alwaysHits: true
        actionTemplate: [{ actionId: 'boss_earthquake', targetMode: 'aoe' }],
      });
      const evasivePlayer = makeParticipant({
        playerId: 'p1', hp: 200, maxHp: 200,
        stats: makeStats({ dodge: 100, evasion: 50 }),
        template: [{ actionId: 'defend', sortOrder: 0 }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [evasivePlayer], mobs: [mob], roundNumber: 1 }),
        alwaysMissRng,
      );

      // alwaysHits bypasses hit resolution — damage dealt despite max evasion
      expect(result.participantResults[0].damageTaken).toBeGreaterThan(0);
      const mobLog = result.roundLog.phases.mobActions[0];
      expect(mobLog.targets[0].dodged).toBe(false);
    });

    it('evasion tank viability: dodge reduces mob normal attack damage taken across rounds', () => {
      // High-evasion player should take less total damage than a low-evasion player
      // over multiple rounds against normal attacks
      const mob = makeMob({
        id: 'mob1', hp: 999, maxHp: 999,
        stats: makeStats({ accuracy: 15, damageMin: 20, damageMax: 20 }),
        actionTemplate: [{ actionId: 'boss_physical_attack', targetMode: 'single_target' }],
      });

      // Low evasion player: roll 0.19 should hit (hitChance ~0.95 for accuracy 15 vs avoid 5)
      const lowEvade = makeParticipant({
        playerId: 'p1', hp: 500, maxHp: 500,
        stats: makeStats({ dodge: 5, evasion: 0 }),
        template: [{ actionId: 'defend', sortOrder: 0 }],
      });

      // High evasion player: same roll might miss (hitChance lower for accuracy 15 vs avoid 50)
      const highEvade = makeParticipant({
        playerId: 'p2', hp: 500, maxHp: 500,
        stats: makeStats({ dodge: 30, evasion: 20 }),
        template: [{ actionId: 'defend', sortOrder: 0 }],
      });

      const marginalRng: RaidRoundRng = {
        rollHitChance: () => 0.25,
        rollDamage: () => 20,
        rollCrit: () => false,
      };

      const lowResult = resolveRaidRound(
        makeInput({ participants: [lowEvade], mobs: [{ ...mob }], roundNumber: 1 }),
        marginalRng,
      );
      const highResult = resolveRaidRound(
        makeInput({ participants: [highEvade], mobs: [{ ...mob }], roundNumber: 1 }),
        marginalRng,
      );

      // Low evasion should be hit, high evasion should dodge
      expect(lowResult.participantResults[0].damageTaken).toBeGreaterThan(0);
      expect(highResult.participantResults[0].damageTaken).toBe(0);
    });

    it('mob alwaysApplies effect applies debuff even when attack is dodged', () => {
      // Create a custom mob action: dodgeable normal attack with alwaysApplies debuff
      const customMobAction: ActionDefinition = {
        id: 'mob_cursed_strike',
        name: 'Cursed Strike',
        description: 'A cursed blow that marks even on miss.',
        actionType: 'normal_attack',
        category: 'offensive',
        cost: { stamina: 0, mana: 0 },
        damageMultiplier: 1.0,
        damageType: 'physical',
        // No alwaysHits — this can be dodged
        effect: {
          name: 'Cursed',
          stat: 'defence',
          modifier: -5,
          duration: 2,
          isDebuff: true,
          alwaysApplies: true,
        },
      };

      // Temporarily inject into BOSS_ACTION_DEFINITIONS via mob's action defs
      const originalDefs = { ...BOSS_ACTION_DEFINITIONS };
      (BOSS_ACTION_DEFINITIONS as Record<string, ActionDefinition>)['mob_cursed_strike'] = customMobAction;

      const mob = makeMob({
        id: 'mob1', hp: 200, maxHp: 200,
        stats: makeStats({ accuracy: 5, damageMin: 10, damageMax: 10 }),
        actionTemplate: [{ actionId: 'mob_cursed_strike', targetMode: 'single_target' }],
      });
      const evasivePlayer = makeParticipant({
        playerId: 'p1', hp: 200, maxHp: 200,
        stats: makeStats({ dodge: 50, evasion: 30 }),
        template: [{ actionId: 'defend', sortOrder: 0 }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [evasivePlayer], mobs: [mob], roundNumber: 1 }),
        alwaysMissRng,
      );

      // Attack should be dodged (no damage)
      expect(result.participantResults[0].damageTaken).toBe(0);
      const mobLog = result.roundLog.phases.mobActions[0];
      expect(mobLog.targets[0].dodged).toBe(true);

      // But alwaysApplies debuff should still be applied
      const effects = result.participantResults[0].activeEffectsAfter;
      const cursed = effects.find(e => e.stat === 'defence' && e.name === 'Cursed');
      expect(cursed).toBeDefined();
      expect(cursed!.modifier).toBe(-5);

      // Restore original defs
      Object.keys(BOSS_ACTION_DEFINITIONS).forEach(k => {
        if (!(k in originalDefs)) delete (BOSS_ACTION_DEFINITIONS as Record<string, ActionDefinition>)[k];
      });
    });

    it('boss debuff (alwaysHits) cannot be dodged', () => {
      const mob = makeMob({
        id: 'mob1', hp: 200, maxHp: 200,
        stats: makeStats({ accuracy: 5 }),
        // boss_wither has alwaysHits: true, applies defence debuff
        actionTemplate: [{ actionId: 'boss_wither', targetMode: 'single_target' }],
      });
      const evasivePlayer = makeParticipant({
        playerId: 'p1', hp: 200, maxHp: 200,
        stats: makeStats({ dodge: 100, evasion: 50 }),
        template: [{ actionId: 'defend', sortOrder: 0 }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [evasivePlayer], mobs: [mob], roundNumber: 1 }),
        alwaysMissRng,
      );

      // Debuff should apply despite max evasion (alwaysHits bypasses hit check)
      const effects = result.participantResults[0].activeEffectsAfter;
      const withered = effects.find(e => e.stat === 'defence');
      expect(withered).toBeDefined();
      expect(withered!.modifier).toBe(-8);
    });

    describe('glancing blows', () => {
      const HALF_DAMAGE = { ...ORIGINAL_GAME_NUMBERS, 'COMBAT_CONSTANTS.GLANCING_BLOW_DAMAGE': 0.5 };

      function takeEarthquake(rng: RaidRoundRng, numbers = HALF_DAMAGE, actionId = 'boss_earthquake') {
        const result = resolveRaidRound(
          makeInput({
            participants: [makeParticipant({ hp: 200, maxHp: 200, template: [{ actionId: 'rest', sortOrder: 0 }] })],
            mobs: [makeMob({ stats: makeStats({ damageMin: 20, damageMax: 20 }), actionTemplate: [{ actionId, targetMode: 'aoe' }] })],
            numbers,
          }),
          rng,
        );
        const { damageTaken, activeEffectsAfter } = result.participantResults[0];
        return { damageTaken, activeEffectsAfter, target: result.roundLog.phases.mobActions[0].targets[0] };
      }

      it('does half its damage when the player dodges an attack that always hits', () => {
        const hit = takeEarthquake(alwaysHitRng);
        const dodged = takeEarthquake(alwaysMissRng);

        expect(hit.target).toMatchObject({ dodged: false, damageTaken: hit.damageTaken });
        expect(hit.target.glanced).toBeUndefined();
        expect(dodged.damageTaken).toBe(Math.floor(hit.damageTaken / 2));
        expect(dodged.target).toMatchObject({ dodged: false, glanced: true, damageTaken: dodged.damageTaken, hitRollValue: 1 });
      });

      it('still applies the effect of the attack', () => {
        const dodged = takeEarthquake(alwaysMissRng, HALF_DAMAGE, 'boss_wither');

        expect(dodged.target.glanced).toBe(true);
        expect(dodged.activeEffectsAfter).toContainEqual(expect.objectContaining({ stat: 'defence', modifier: -8 }));
      });

      it('rolls no dodge with the original numbers', () => {
        let rolls = 0;
        const countingRng: RaidRoundRng = { ...alwaysMissRng, rollHitChance: () => { rolls++; return 1; } };

        const { target } = takeEarthquake(countingRng, ORIGINAL_GAME_NUMBERS);

        expect(rolls).toBe(0);
        expect(target.glanced).toBeUndefined();
        expect(target.hitChance).toBeUndefined();
      });
    });
  });

  describe('encounter role spike actions', () => {
    const roleSpikeCases = [
      ['elite_venom_strike', 'elite', 'magic', 1.5],
      ['elite_maul', 'elite', 'physical', 1.6],
      ['elite_backstab', 'elite', 'physical', 1.7],
      ['elite_crushing_blow', 'elite', 'physical', 1.7],
      ['elite_arcane_lance', 'elite', 'magic', 1.65],
      ['elite_draining_strike', 'elite', 'magic', 1.5],
      ['mini_boss_execution_strike', 'mini_boss', 'physical', 2.1],
      ['mini_boss_arcane_spike', 'mini_boss', 'magic', 2.1],
    ] as const;

    it('elite_venom_strike is an always-hit magic spike with poison pressure', () => {
      const definition = BOSS_ACTION_DEFINITIONS.elite_venom_strike;

      expect(definition).toEqual(expect.objectContaining({
        id: 'elite_venom_strike',
        actionType: 'damage_spell',
        damageType: 'magic',
        alwaysHits: true,
        damageMultiplier: expect.any(Number),
      }));
      expect(definition.damageMultiplier).toBe(
        1.5 * ENCOUNTER_SITE_ROLE_CONSTANTS.ROLE_ACTION_MULTIPLIERS.elite.spikeDamage,
      );
      expect(definition.effect).toEqual(expect.objectContaining({
        name: 'Venom-Touched',
        stat: 'poison',
        modifier: 0,
        duration: 3,
        isDebuff: true,
        damagePerRound: 4,
        dotDamageType: 'magic',
      }));
    });

    it.each(roleSpikeCases)(
      '%s is tuned by encounter role action multipliers',
      (actionId, role, damageType, baseMultiplier) => {
        const definition = BOSS_ACTION_DEFINITIONS[actionId];

        expect(definition).toBeDefined();
        expect(definition.alwaysHits).toBe(true);
        expect(definition.damageMultiplier).toBe(
          baseMultiplier * ENCOUNTER_SITE_ROLE_CONSTANTS.ROLE_ACTION_MULTIPLIERS[role].spikeDamage,
        );
        expect(definition.damageType).toBe(damageType);
      },
    );

    it('elite_draining_strike uses whole-percent life leech semantics', () => {
      expect(BOSS_ACTION_DEFINITIONS.elite_draining_strike.lifeLeechPercent).toBe(25);
    });

    it('elite_draining_strike heals the mob for life leech damage dealt', () => {
      const participant = makeParticipant({
        template: [{ actionId: 'defend', sortOrder: 0 }],
        stats: makeStats({ magicDefence: 0, defence: 0 }),
        hp: 100,
        maxHp: 100,
      });
      const mob = makeMob({
        id: 'drainer',
        hp: 50,
        maxHp: 100,
        stats: makeStats({
          hp: 100,
          maxHp: 100,
          damageMin: 20,
          damageMax: 20,
          damageType: 'magic',
          accuracy: 100,
        }),
        actionTemplate: [{ actionId: 'elite_draining_strike', targetMode: 'single_target' }],
      });

      const result = resolveRaidRound(
        makeInput({ participants: [participant], mobs: [mob] }),
        alwaysHitRng,
      );

      expect(result.mobActionResults[0].damageDealt).toBeGreaterThan(0);
      const expectedHeal = Math.floor(
        result.mobActionResults[0].damageDealt * BOSS_ACTION_DEFINITIONS.elite_draining_strike.lifeLeechPercent! / 100,
      );
      expect(result.mobActionResults[0].healingDone).toBe(expectedHeal);
      expect(result.mobsAfter[0].hp).toBe(50 + expectedHeal);
    });
  });

  describe('pinned effect', () => {
    it('mob with pinned effect skips its attack', () => {
      const startHp = 200;
      const input = makeInput({
        participants: [makeParticipant({
          hp: startHp, maxHp: startHp,
          stats: makeStats({ hp: startHp, maxHp: startHp }),
          template: [{ actionId: 'normal_attack', sortOrder: 0 }],
        })],
        mobs: [
          makeMob({
            hp: 500, maxHp: 500,
            stats: makeStats({ damageMin: 50, damageMax: 50, hp: 500, maxHp: 500 }),
            activeEffects: [{ name: 'Pinned', stat: 'pinned', modifier: 0, roundsRemaining: 1 }],
          }),
        ],
      });
      const result = resolveRaidRound(input, alwaysHitRng);
      // Player should take no damage from the pinned mob
      expect(result.participantResults[0].hpAfter).toBe(startHp);
    });

    it('mob without pinned effect attacks normally', () => {
      const startHp = 200;
      const input = makeInput({
        participants: [makeParticipant({
          hp: startHp, maxHp: startHp,
          stats: makeStats({ hp: startHp, maxHp: startHp }),
          template: [{ actionId: 'normal_attack', sortOrder: 0 }],
        })],
        mobs: [makeMob({
          hp: 500, maxHp: 500,
          stats: makeStats({ damageMin: 50, damageMax: 50, hp: 500, maxHp: 500 }),
        })],
      });
      const result = resolveRaidRound(input, alwaysHitRng);
      expect(result.participantResults[0].hpAfter).toBeLessThan(startHp);
    });

    it('pinned effect is consumed after one round', () => {
      const input = makeInput({
        participants: [makeParticipant({
          template: [{ actionId: 'normal_attack', sortOrder: 0 }],
        })],
        mobs: [
          makeMob({
            hp: 500, maxHp: 500,
            stats: makeStats({ hp: 500, maxHp: 500 }),
            activeEffects: [{ name: 'Pinned', stat: 'pinned', modifier: 0, roundsRemaining: 1 }],
          }),
        ],
      });
      const result = resolveRaidRound(input, alwaysHitRng);
      const mob = result.mobsAfter[0];
      const pinnedEffect = mob?.activeEffects.find(e => e.stat === 'pinned');
      expect(pinnedEffect).toBeUndefined();
    });
  });

  describe('announced attacks', () => {
    const ANNOUNCED_BLOW: BossTemplateAction = { actionId: 'elite_crushing_blow', targetMode: 'single_target', isTelegraphed: true };
    const ATTACK: BossTemplateAction = { actionId: 'boss_physical_attack', targetMode: 'single_target' };
    const giant = (overrides: Partial<ExpeditionMobState> = {}) => makeMob({
      hp: 500, maxHp: 500,
      stats: makeStats({ damageMin: 10, damageMax: 30 }),
      actionTemplate: [ANNOUNCED_BLOW, ATTACK, ANNOUNCED_BLOW],
      ...overrides,
    });
    const reaction = (type: ReactionConditionType, actionId: string, threshold?: number): RaidParticipant['template'][number] => ({
      sortOrder: 0, actionId, isReaction: true, condition: { type, threshold },
    });
    const step = { sortOrder: 0, actionId: 'normal_attack' };

    describe('the lost move after Counter or Ward', () => {
      const blowsIn = (
        rounds: number, actionId: string, mob: ExpeditionMobState, options: Partial<RaidRoundInput> = { counterStaggers: true },
      ) => {
        let mobs = [mob];
        return Array.from({ length: rounds }, (_, index) => {
          const result = resolveRaidRound(makeInput({
            ...options, mobs, roundNumber: index + 1,
            participants: [makeParticipant({ hp: 900, maxHp: 900, mana: 500, template: [{ sortOrder: 0, actionId }] })],
          }), alwaysHitRng);
          mobs = result.mobsAfter;
          return {
            move: result.roundLog.phases.mobActions[0].actionId,
            announced: result.roundLog.telegraphs.length > 0,
          };
        });
      };

      it('costs the monster exactly its next move, which is not announced either', () => {
        const mob = giant({ actionTemplate: [ANNOUNCED_BLOW, ANNOUNCED_BLOW, ANNOUNCED_BLOW, ATTACK] });
        expect(blowsIn(4, 'counter', mob)).toEqual([
          { move: 'elite_crushing_blow', announced: false },
          { move: 'staggered', announced: true },
          { move: 'elite_crushing_blow', announced: false },
          { move: 'staggered', announced: true },
        ]);
      });

      it('stays at one round in the result of its round when the next one is played', () => {
        const participants = [makeParticipant({ hp: 900, maxHp: 900, template: [{ sortOrder: 0, actionId: 'counter' }] })];
        const { mobsAfter } = resolveRaidRound(
          makeInput({ mobs: [giant()], participants, counterStaggers: true }), alwaysHitRng,
        );
        resolveRaidRound(makeInput({ mobs: mobsAfter, participants, roundNumber: 2 }), alwaysHitRng);
        expect(mobsAfter[0].activeEffects).toEqual([expect.objectContaining({ name: 'Staggered', roundsRemaining: 1 })]);
      });

      it('follows a magic attack that Ward stops', () => {
        const mob = giant({
          actionTemplate: [{ actionId: 'elite_arcane_lance', targetMode: 'single_target', isTelegraphed: true }, ATTACK],
        });
        expect(blowsIn(2, 'ward', mob).map(({ move }) => move)).toEqual(['elite_arcane_lance', 'staggered']);
        expect(blowsIn(2, 'counter', mob).map(({ move }) => move)).toEqual(['elite_arcane_lance', 'boss_physical_attack']);
      });

      it.each([
        { name: 'an attack without an announcement', mob: giant({ actionTemplate: [ATTACK] }), action: 'counter', options: { counterStaggers: true } },
        { name: 'Defend', mob: giant(), action: 'defend', options: { counterStaggers: true } },
        { name: 'a fight without this rule', mob: giant(), action: 'counter', options: {} },
      ])('does not come with $name', ({ mob, action, options }) => {
        expect(blowsIn(2, action, mob, options)[1].move).toBe('boss_physical_attack');
      });
    });

    describe('the announcement in the log', () => {
      const announce = (mob: ExpeditionMobState, participants = [makeParticipant()]) => resolveRaidRound(
        makeInput({ mobs: [mob], participants, roundNumber: 2 }), alwaysHitRng,
      ).roundLog.telegraphs;

      it('says what comes, and what a single player has to expect of it', () => {
        // 20 on average, times the multiplier of the move, less 5 defence
        const raw = 20 * BOSS_ACTION_DEFINITIONS.elite_crushing_blow.damageMultiplier!;
        expect(announce(giant())).toEqual([expect.objectContaining({
          mobId: 'mob1', actionId: 'elite_crushing_blow', damageType: 'physical', expectedDamage: applyDefenceReduction(Math.floor(raw), 5),
        })]);
      });

      it('counts effects on both sides', () => {
        const [plain] = announce(giant());
        const [stronger] = announce(giant({ activeEffects: [{ name: 'Rage', stat: 'attackPercent', modifier: 0.5, roundsRemaining: 5 }] }));
        const [protectedPlayer] = announce(giant(), [makeParticipant({
          activeEffects: [{ name: 'Fortitude', stat: 'defence', modifier: 40, roundsRemaining: 5 }],
        })]);
        expect(stronger.expectedDamage).toBeGreaterThan(plain.expectedDamage!);
        expect(protectedPlayer.expectedDamage).toBeLessThan(plain.expectedDamage!);
      });

      it('has no number when several players fight, because each of them takes another damage', () => {
        const [entry] = announce(giant(), [makeParticipant(), makeParticipant({ playerId: 'p2' })]);
        expect(entry).toMatchObject({ damageType: 'physical' });
        expect(entry.expectedDamage).toBeUndefined();
      });

      it('has no damage type for a move that is no attack', () => {
        const [entry] = announce(giant({ actionTemplate: [ATTACK, ATTACK, { actionId: 'boss_rest', targetMode: 'single_target', isTelegraphed: true }] }));
        expect(entry).toMatchObject({ actionId: 'boss_rest' });
        expect(entry.damageType).toBeUndefined();
      });
    });

    describe('reactions of the template', () => {
      const act = (participants: RaidParticipant[], mobs: ExpeditionMobState[], options: Partial<RaidRoundInput> = {}) => (
        resolveRaidRound(makeInput({ participants, mobs, ...options }), alwaysHitRng).participantResults.map(({ actionId }) => actionId)
      );
      const counterer = (threshold: number, overrides: Partial<RaidParticipant> = {}) => makeParticipant({
        template: [reaction('physical_announced', 'counter', threshold), step], ...overrides,
      });

      it('answer an announced attack that hurts enough', () => {
        expect(act([counterer(10)], [giant()])).toEqual(['counter']);
        expect(act([counterer(90)], [giant()])).toEqual(['normal_attack']);
        expect(act([counterer(0)], [giant({ actionTemplate: [ATTACK] })])).toEqual(['normal_attack']);
      });

      it('leave an attack on a single target to the one who has the attention of the monsters', () => {
        const pair = [counterer(0, { playerId: 'p1' }), counterer(0, { playerId: 'p2' })];
        const threatTable = initThreatTable(['p1', 'p2']).map(entry => ({ ...entry, threat: entry.playerId === 'p2' ? 50 : 10 }));
        expect(act(pair, [giant()], { threatTable })).toEqual(['normal_attack', 'counter']);
        expect(act(pair, [giant({ actionTemplate: [{ ...ANNOUNCED_BLOW, targetMode: 'aoe' }] })], { threatTable })).toEqual(['counter', 'counter']);
      });

      it('count the enemies that are alive', () => {
        const sweeper = makeParticipant({ template: [reaction('enemies_at_least', 'defend', 2), step] });
        expect(act([sweeper], [giant(), giant({ id: 'mob2' })])).toEqual(['defend']);
        expect(act([sweeper], [giant(), giant({ id: 'mob2', hp: 0 })])).toEqual(['normal_attack']);
      });

      it('do nothing twice: a move in place of a potion costs and protects like any other', () => {
        const thirsty = makeParticipant({
          hp: 20, template: [{ sortOrder: 0, actionId: 'use_hp_potion', isReaction: true, condition: { type: 'resource_below', resource: 'hp', threshold: 50 } }, { sortOrder: 0, actionId: 'counter' }],
        });
        const { participantResults: [result] } = resolveRaidRound(makeInput({ participants: [thirsty], mobs: [giant()] }), alwaysHitRng);
        const cost = BASE_ACTION_DEFINITIONS.counter.cost.stamina;
        expect(result).toMatchObject({ actionId: 'counter', damageTaken: 0, staminaAfter: Math.min(100, 100 - cost + 10) });
      });
    });

    describe('the aim of an attack', () => {
      const weak = giant({ id: 'weak', hp: 50, actionTemplate: [ATTACK] });
      const strong = giant({ id: 'strong', stats: makeStats({ damageMax: 99 }), actionTemplate: [ATTACK] });
      const announcing = giant({ id: 'announcing', hp: 400 });
      const hit = (overrides: Partial<RaidParticipant>) => {
        const attack = resolveRaidRound(
          makeInput({ participants: [makeParticipant(overrides)], mobs: [weak, strong, announcing] }), alwaysHitRng,
        ).roundLog.phases.playerAttacks[0];
        return attack.entryType === 'attack' ? attack.targetMobId : undefined;
      };

      it.each([
        { aim: undefined, expected: 'weak' },
        { aim: 'weakest' as const, expected: 'weak' },
        { aim: 'strongest' as const, expected: 'strong' },
        { aim: 'announcing' as const, expected: 'announcing' },
      ])('$aim hits $expected', ({ aim, expected }) => {
        expect(hit({ template: [{ ...step, aim }] })).toBe(expected);
      });

      it('gives way to a target chosen by hand', () => {
        expect(hit({ template: [{ ...step, aim: 'strongest' }], targetMobId: 'weak' })).toBe('weak');
      });
    });
  });

  describe('new AoE actions', () => {
    const aoeActions = ['scatter_shot', 'frost_nova', 'blizzard', 'whirlwind'];

    for (const actionId of aoeActions) {
      it(`${actionId} hits all alive mobs`, () => {
        const mobHp = 500;
        const input = makeInput({
          participants: [makeParticipant({
            template: [{ actionId, sortOrder: 0 }],
            mana: 200, maxMana: 200,
          })],
          mobs: [
            makeMob({ id: 'mob1', hp: mobHp, maxHp: mobHp, stats: makeStats({ hp: mobHp, maxHp: mobHp }) }),
            makeMob({ id: 'mob2', hp: mobHp, maxHp: mobHp, stats: makeStats({ hp: mobHp, maxHp: mobHp }) }),
            makeMob({ id: 'mob3', hp: mobHp, maxHp: mobHp, stats: makeStats({ hp: mobHp, maxHp: mobHp }) }),
          ],
        });
        const result = resolveRaidRound(input, alwaysHitRng);
        for (const mob of result.mobsAfter) {
          expect(mob.hp).toBeLessThan(mobHp);
        }
      });
    }
  });

  describe('suppressed debuff', () => {
    it('scatter_shot applies Suppressed to all targets', () => {
      const input = makeInput({
        participants: [makeParticipant({
          template: [{ actionId: 'scatter_shot', sortOrder: 0 }],
        })],
        mobs: [
          makeMob({ id: 'mob1', hp: 500, maxHp: 500, stats: makeStats({ hp: 500, maxHp: 500 }) }),
          makeMob({ id: 'mob2', hp: 500, maxHp: 500, stats: makeStats({ hp: 500, maxHp: 500 }) }),
        ],
      });
      const result = resolveRaidRound(input, alwaysHitRng);
      for (const mob of result.mobsAfter) {
        const suppressed = mob.activeEffects.find(e => e.name === 'Suppressed');
        expect(suppressed).toBeDefined();
        expect(suppressed!.stat).toBe('accuracy');
        expect(suppressed!.modifier).toBe(-15);
      }
    });
  });

  describe('rally group buff', () => {
    it('rally applies defence buff to all alive participants', () => {
      const input = makeInput({
        participants: [
          makeParticipant({
            playerId: 'p1',
            template: [{ actionId: 'rally', sortOrder: 0 }],
            stamina: 100, maxStamina: 100,
            mana: 100, maxMana: 100,
          }),
          makeParticipant({
            playerId: 'p2',
            template: [{ actionId: 'normal_attack', sortOrder: 0 }],
          }),
        ],
        mobs: [makeMob({ hp: 500, maxHp: 500, stats: makeStats({ hp: 500, maxHp: 500 }) })],
      });
      const result = resolveRaidRound(input, alwaysHitRng);
      // Both participants should have the Rally buff
      for (const p of result.participantResults) {
        const rallyBuff = p.activeEffectsAfter.find(e => e.name === 'Rally');
        expect(rallyBuff).toBeDefined();
        expect(rallyBuff!.stat).toBe('defence');
        expect(rallyBuff!.modifier).toBe(15);
      }
    });
  });

  describe('self-buff actions in raids', () => {
    it('battle_cry applies attack buff to the caster', () => {
      const input = makeInput({
        participants: [makeParticipant({
          template: [{ actionId: 'battle_cry', sortOrder: 0 }],
          stamina: 100, maxStamina: 100,
        })],
        mobs: [makeMob({ hp: 500, maxHp: 500, stats: makeStats({ hp: 500, maxHp: 500 }) })],
      });
      const result = resolveRaidRound(input, alwaysHitRng);
      const buff = result.participantResults[0].activeEffectsAfter.find(e => e.name === 'Battle Cry');
      expect(buff).toBeDefined();
      expect(buff!.stat).toBe('attack');
      expect(buff!.modifier).toBe(15);
    });

    it('enhanced_fortitude applies defence buff to the caster', () => {
      const input = makeInput({
        participants: [makeParticipant({
          template: [{ actionId: 'enhanced_fortitude', sortOrder: 0 }],
          mana: 100, maxMana: 100,
        })],
        mobs: [makeMob({ hp: 500, maxHp: 500, stats: makeStats({ hp: 500, maxHp: 500 }) })],
      });
      const result = resolveRaidRound(input, alwaysHitRng);
      const buff = result.participantResults[0].activeEffectsAfter.find(e => e.name === 'Fortitude');
      expect(buff).toBeDefined();
      expect(buff!.stat).toBe('defence');
      expect(buff!.modifier).toBe(20);
    });

    it('self-buff does not apply to other participants', () => {
      const input = makeInput({
        participants: [
          makeParticipant({
            playerId: 'p1',
            template: [{ actionId: 'battle_cry', sortOrder: 0 }],
            stamina: 100, maxStamina: 100,
          }),
          makeParticipant({
            playerId: 'p2',
            template: [{ actionId: 'normal_attack', sortOrder: 0 }],
          }),
        ],
        mobs: [makeMob({ hp: 500, maxHp: 500, stats: makeStats({ hp: 500, maxHp: 500 }) })],
      });
      const result = resolveRaidRound(input, alwaysHitRng);
      const p1Buff = result.participantResults[0].activeEffectsAfter.find(e => e.name === 'Battle Cry');
      const p2Buff = result.participantResults[1].activeEffectsAfter.find(e => e.name === 'Battle Cry');
      expect(p1Buff).toBeDefined();
      expect(p2Buff).toBeUndefined();
    });
  });

  describe('splash hit cascade', () => {
    it('redirects missed attack to next alive mob when splashCascade is true', () => {
      // Use a RNG that misses on first call (primary target), hits on second call (cascade target)
      let hitCallCount = 0;
      const missFirstThenHitRng: RaidRoundRng = {
        rollHitChance: () => {
          hitCallCount++;
          // First call: miss (return 1.0, above any hitChance)
          // Subsequent calls: hit (return 0, below any hitChance)
          return hitCallCount <= 1 ? 1.0 : 0;
        },
        rollDamage: (min: number) => min,
        rollCrit: () => false,
      };

      const mob1 = makeMob({
        id: 'mob1',
        hp: 100, maxHp: 100,
        stats: makeStats({ dodge: 0, evasion: 0 }),
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });
      const mob2 = makeMob({
        id: 'mob2',
        hp: 100, maxHp: 100,
        stats: makeStats({ dodge: 0, evasion: 0 }),
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });
      const p = makeParticipant({
        playerId: 'p1',
        targetMobId: 'mob1',
        stats: makeStats({ accuracy: 10, damageMin: 20, damageMax: 20 }),
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p], mobs: [mob1, mob2], splashCascade: true }),
        missFirstThenHitRng,
      );

      const pr = result.participantResults[0];
      // Attack cascaded to mob2 — damage should have been dealt
      expect(pr.damageDealt).toBeGreaterThan(0);
      expect(pr.hit).toBe(true);
      expect(result.roundLog.phases.playerAttacks).toMatchObject([
        { targetMobId: 'mob1', splashCascade: [{ targetMobId: 'mob2', hit: true, totalDamage: pr.damageDealt }] },
      ]);
    });

    it('records a miss when all cascade targets also miss', () => {
      // RNG always returns 1 — every hit check fails for all mobs
      const mob1 = makeMob({
        id: 'mob1',
        hp: 100, maxHp: 100,
        stats: makeStats({ dodge: 0, evasion: 0 }),
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });
      const mob2 = makeMob({
        id: 'mob2',
        hp: 100, maxHp: 100,
        stats: makeStats({ dodge: 0, evasion: 0 }),
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });
      const p = makeParticipant({
        playerId: 'p1',
        targetMobId: 'mob1',
        stats: makeStats({ accuracy: 10, damageMin: 20, damageMax: 20 }),
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p], mobs: [mob1, mob2], splashCascade: true }),
        alwaysMissRng, // 1.0 roll — misses everything including cascade
      );

      const pr = result.participantResults[0];
      // All mobs missed — no damage
      expect(pr.damageDealt).toBe(0);
      expect(pr.hit).toBe(false);
    });

    it('does not cascade when splashCascade is false or undefined', () => {
      // Same missFirst RNG but without splashCascade — miss stays a miss
      let hitCallCount2 = 0;
      const missFirstThenHitRng2: RaidRoundRng = {
        rollHitChance: () => {
          hitCallCount2++;
          return hitCallCount2 <= 1 ? 1.0 : 0;
        },
        rollDamage: (min: number) => min,
        rollCrit: () => false,
      };

      const mob1 = makeMob({
        id: 'mob1',
        hp: 100, maxHp: 100,
        stats: makeStats({ dodge: 0, evasion: 0 }),
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });
      const mob2 = makeMob({
        id: 'mob2',
        hp: 100, maxHp: 100,
        stats: makeStats({ dodge: 0, evasion: 0 }),
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      });
      const p = makeParticipant({
        playerId: 'p1',
        targetMobId: 'mob1',
        stats: makeStats({ accuracy: 10, damageMin: 20, damageMax: 20 }),
      });

      const result = resolveRaidRound(
        makeInput({ participants: [p], mobs: [mob1, mob2] }), // no splashCascade
        missFirstThenHitRng2,
      );

      const pr = result.participantResults[0];
      // No cascade — initial miss stays a miss
      expect(pr.damageDealt).toBe(0);
      expect(pr.hit).toBe(false);
    });
  });

  describe('raid set bonuses', () => {
    const makeSetBonuses = (overrides: Partial<NonNullable<RaidParticipant['setBonuses']>> = {}) => ({
      counterTaunts: false, doubleHitPercent: 0, healSplashPercent: 0, ...overrides,
    });
    const makeRestingMob = (overrides: Partial<ExpeditionMobState> = {}) => makeMob({
      hp: 500, maxHp: 500,
      stats: makeStats({ defence: 0, magicDefence: 0, dodge: 0 }),
      actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      ...overrides,
    });

    /** Answers with the given numbers from 0 to 1 in turn, and writes down what was asked. */
    const makeScriptedRng = (...answers: number[]) => {
      const asked: string[] = [];
      const next = (question: string) => {
        asked.push(question);
        const answer = answers.shift();
        if (answer === undefined) throw new Error(`No answer left for ${asked.join(', ')}`);
        return answer;
      };
      const rng: RaidRoundRng = {
        rollHitChance: () => next('hit'),
        rollDamage: (min, max) => min + Math.floor(next('damage') * (max - min + 1)),
        rollCrit: (chance) => next('crit') < chance,
      };
      return { rng, asked };
    };

    describe('Sharpshooter: a second hit', () => {
      const makeSharpshooter = (overrides: Partial<RaidParticipant> = {}) => makeParticipant({
        stats: makeStats({ damageMin: 10, damageMax: 19, critChance: 0.5 }),
        setBonuses: makeSetBonuses({ doubleHitPercent: 15 }),
        ...overrides,
      });

      it('rolls damage and crit again, without a hit roll and a cost', () => {
        const { rng, asked } = makeScriptedRng(0, 0, 0.9, 0.14, 0.5, 0.1);

        const result = resolveRaidRound(makeInput({ participants: [makeSharpshooter()], mobs: [makeRestingMob()] }), rng);

        expect(asked).toEqual(['hit', 'damage', 'crit', 'hit', 'damage', 'crit']);
        expect(result.roundLog.phases.playerAttacks).toEqual([
          expect.objectContaining({
            actionLabel: 'Normal Attack', hitRollValue: 0, staminaCost: 20, hit: true, crit: false, damageRoll: 10, totalDamage: 10,
          }),
          {
            entryType: 'attack', playerId: 'p1', username: 'p1', actionId: 'normal_attack', actionLabel: 'Normal Attack (double hit)',
            targetMobId: 'mob1', targetMobName: 'Goblin', staminaCost: 0, manaCost: 0,
            hit: true, crit: true, damageRoll: 15, totalDamage: 22,
          },
        ]);
        expect(result.participantResults[0]).toMatchObject({ damageDealt: 32, isCritical: true, staminaAfter: 90 });
        expect(result.mobsAfter[0].hp).toBe(468);
        expect(result.threatTableAfter[0].threat).toBe(32);
      });

      it.each([
        { name: 'the roll is not below the chance', answers: [0, 0, 0.9, 0.15], asks: ['hit', 'damage', 'crit', 'hit'] },
        { name: 'the attack misses', answers: [1], asks: ['hit'] },
        { name: 'the first hit kills the mob', answers: [0, 0, 0.9], asks: ['hit', 'damage', 'crit'], mobHp: 10 },
        { name: 'the player has no such bonus', answers: [0, 0, 0.9], asks: ['hit', 'damage', 'crit'], setBonuses: makeSetBonuses() },
        { name: 'the player has no bonuses at all', answers: [0, 0, 0.9], asks: ['hit', 'damage', 'crit'], setBonuses: undefined },
      ])('stays away when $name', ({ answers, asks, mobHp = 500, ...overrides }) => {
        const { rng, asked } = makeScriptedRng(...answers);

        const result = resolveRaidRound(
          makeInput({ participants: [makeSharpshooter(overrides)], mobs: [makeRestingMob({ hp: mobHp })] }),
          rng,
        );

        expect(asked).toEqual(asks);
        expect(result.roundLog.phases.playerAttacks).toHaveLength(1);
      });

      it.each([
        { name: 'on its own', setBonuses: undefined, hits: 0.09, misses: 0.1 },
        { name: 'on top of the set bonus', setBonuses: makeSetBonuses({ doubleHitPercent: 15 }), hits: 0.24, misses: 0.25 },
      ])('counts the chance from Speed $name', ({ setBonuses, hits, misses }) => {
        const attacksWith = (roll: number) => {
          const player = makeSharpshooter({ stats: makeStats({ doubleHitChance: 0.1 }), setBonuses });
          const { rng } = makeScriptedRng(0, 0, 0.9, roll, 0, 0.9);
          return resolveRaidRound(makeInput({ participants: [player], mobs: [makeRestingMob()] }), rng).roundLog.phases.playerAttacks;
        };

        expect(attacksWith(hits)).toHaveLength(2);
        expect(attacksWith(misses)).toHaveLength(1);
      });

      it('has its own roll for each mob that an area attack hits', () => {
        const { rng, asked } = makeScriptedRng(0, 0, 0.9, 0, 0, 0.9, 1, 0, 0, 0.9, 0.9);
        const mobs = ['mob1', 'mob2', 'mob3'].map(id => makeRestingMob({ id }));

        const result = resolveRaidRound(
          makeInput({ participants: [makeSharpshooter({ template: [{ actionId: 'cleave', sortOrder: 0 }] })], mobs }),
          rng,
        );

        expect(asked).toEqual(['hit', 'damage', 'crit', 'hit', 'damage', 'crit', 'hit', 'hit', 'damage', 'crit', 'hit']);
        expect(result.mobsAfter.map(mob => mob.hp)).toEqual([484, 500, 492]);
      });

      it('meets the same defence as the first hit and leaves no second effect', () => {
        const mob = makeRestingMob({ stats: makeStats({ defence: 100, dodge: 0 }) });
        const player = makeSharpshooter({
          stats: makeStats({ damageMin: 20, damageMax: 20 }),
          template: [{ actionId: 'death_mark', sortOrder: 0 }],
          setBonuses: makeSetBonuses({ doubleHitPercent: 100 }),
        });

        const result = resolveRaidRound(makeInput({ participants: [player], mobs: [mob] }), alwaysHitRng);

        // 20 x 2.5 = 50, half of it against 100 defence. The mark lowers the defence from the next attack on.
        expect(result.roundLog.phases.playerAttacks).toEqual([
          expect.objectContaining({ totalDamage: 25 }),
          expect.objectContaining({ totalDamage: 25 }),
        ]);
        expect(result.mobsAfter[0].activeEffects.map(effect => effect.name)).toEqual(['Death Mark']);
      });
    });

    describe('Vanguard: Counter as a taunt', () => {
      const attackedPlayers = (actionId: string, counterTaunts: boolean) => {
        const participants = [
          makeParticipant({ playerId: 'dealer', template: [{ actionId: 'defend', sortOrder: 0 }] }),
          makeParticipant({ playerId: 'tank', template: [{ actionId, sortOrder: 0 }], setBonuses: makeSetBonuses({ counterTaunts }) }),
        ];
        const threatTable = [
          { playerId: 'dealer', threat: 900, tauntRoundsRemaining: 0 },
          { playerId: 'tank', threat: 0, tauntRoundsRemaining: 0 },
        ];
        const result = resolveRaidRound(makeInput({ participants, threatTable }), alwaysHitRng);
        return { targets: result.mobActionResults[0].targetPlayerIds, tank: result.threatTableAfter[1] };
      };

      it('draws the mobs like Taunt does', () => {
        const countered = attackedPlayers('counter', true);

        expect(countered).toEqual({ targets: ['tank'], tank: { playerId: 'tank', threat: 500, tauntRoundsRemaining: 1 } });
        expect(countered).toEqual(attackedPlayers('taunt', false));
      });

      it.each([['counter', false], ['defend', true]])('leaves them alone after %s with the bonus set to %s', (actionId, counterTaunts) => {
        expect(attackedPlayers(actionId, counterTaunts)).toEqual({
          targets: ['dealer'],
          tank: { playerId: 'tank', threat: 0, tauntRoundsRemaining: 0 },
        });
      });
    });

    describe('Arcanist: the splash of a heal', () => {
      const makeHealer = (overrides: Partial<RaidParticipant> = {}) => makeParticipant({
        playerId: 'healer', username: 'Healer',
        hp: 200, maxHp: 200,
        mana: 100, maxMana: 100,
        template: [{ actionId: 'heal_ally', sortOrder: 0 }],
        healTargetPlayerId: 'healed',
        setBonuses: makeSetBonuses({ healSplashPercent: 30 }),
        ...overrides,
      });
      const makeAlly = (playerId: string, hp: number, maxHp = 100) => makeParticipant({
        playerId, username: playerId, hp, maxHp, template: [{ actionId: 'defend', sortOrder: 0 }],
      });
      const heal = (...participants: RaidParticipant[]) => {
        const result = resolveRaidRound(makeInput({ participants, mobs: [makeRestingMob()] }), alwaysHitRng);
        return {
          hp: result.participantResults.map(r => r.hpAfter),
          healingDone: result.participantResults[0].healingDone,
          threat: result.threatTableAfter[0].threat,
          log: result.roundLog.phases.healing.map(entry => [entry.actionLabel, entry.amountHealed, entry.targetUsername]),
        };
      };

      it('reaches the wounded member with the lowest HP, but not the healed one', () => {
        const result = heal(
          makeHealer(), makeAlly('dead', 0), makeAlly('unhurt', 10, 10), makeAlly('healed', 5), makeAlly('weak', 20), makeAlly('strong', 60),
        );

        // The heal is 30% of 200 = 60, the splash 30% of 60 = 18.
        expect(result).toEqual({
          hp: [200, 0, 10, 65, 38, 60],
          healingDone: 78,
          threat: 39,
          log: [['Heal Ally', 60, 'healed'], ['Heal Ally (splash)', 18, 'weak']],
        });
      });

      it('counts from the whole heal, also when the healed one needs less', () => {
        const result = heal(makeHealer(), makeAlly('healed', 100), makeAlly('weak', 90), makeAlly('strong', 95));

        expect(result).toEqual({
          hp: [200, 100, 100, 95],
          healingDone: 10,
          threat: 5,
          log: [['Heal Ally (splash)', 10, 'weak']],
        });
      });

      it('can reach the healer, and the first of two members with the same HP', () => {
        expect(heal(makeHealer({ hp: 40 }), makeAlly('healed', 5), makeAlly('other', 60)).hp).toEqual([58, 65, 60]);
        expect(heal(makeHealer(), makeAlly('healed', 5), makeAlly('first', 50), makeAlly('second', 50)).hp).toEqual([200, 65, 68, 50]);
      });

      it('follows Minor Heal to somebody else than the healer', () => {
        const healer = makeHealer({ hp: 10, template: [{ actionId: 'minor_heal', sortOrder: 0 }] });

        expect(heal(healer, makeAlly('weak', 50))).toEqual({
          hp: [50, 62],
          healingDone: 52,
          threat: 26,
          log: [['Minor Heal', 40, 'Healer'], ['Minor Heal (splash)', 12, 'weak']],
        });
      });

      it.each([
        { name: 'nobody else is wounded', healer: makeHealer(), other: 100 },
        { name: 'the healer has no such bonus', healer: makeHealer({ setBonuses: makeSetBonuses() }), other: 20 },
        { name: 'the healer has no bonuses at all', healer: makeHealer({ setBonuses: undefined }), other: 20 },
      ])('stays away when $name', ({ healer, other }) => {
        expect(heal(healer, makeAlly('healed', 5), makeAlly('other', other))).toEqual({
          hp: [200, 65, other],
          healingDone: 60,
          threat: 30,
          log: [['Heal Ally', 60, 'healed']],
        });
      });

      it('also comes when the heal takes the place of a potion', () => {
        const healer = makeHealer({
          hp: 10,
          template: [{
            actionId: 'minor_heal', sortOrder: 0,
            condition: { type: 'resource_below', resource: 'hp', threshold: 50 },
            thenActionId: 'use_hp_potion',
          }],
        });

        expect(heal(healer, makeAlly('weak', 50))).toMatchObject({
          hp: [50, 62],
          log: [['Minor Heal', 40, 'Healer'], ['Minor Heal (splash)', 12, 'weak']],
        });
      });
    });
  });
});
