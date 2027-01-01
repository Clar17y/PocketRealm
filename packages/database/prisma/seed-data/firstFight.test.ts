import { describe, expect, it } from 'vitest';
import {
  buildEncounterRaidMob,
  buildPlayerCombatStats,
  calculateManaRegenPerRound,
  calculateMaxHp,
  calculateMaxMana,
  calculateMaxStamina,
  calculateStaminaRegenPerRound,
  initThreatTable,
  resolveRaidRound,
} from '@pocketrealm/game-engine';
import {
  ORIGINAL_GAME_NUMBERS,
  STARTER_LOADOUT,
  type BossTemplateAction,
  type ExpeditionMobState,
  type RaidParticipant,
} from '@pocketrealm/shared';
import {
  ALWAYS_AVAILABLE_ACTION_IDS,
  BASE_ACTION_DEFINITIONS,
} from '@pocketrealm/shared/constants/combatActionDefinitions';
import { IDS } from './ids';
import { getAllItemTemplates } from './items';
import { getAllMobTemplates } from './mobs';

const WEAPON_TYPES = ['melee', 'ranged', 'magic'] as const;

const items = getAllItemTemplates();
const firstFightMobs = STARTER_LOADOUT.firstFightMobNames.map((name) => (
  getAllMobTemplates().find((mob) => mob.name === name && mob.zoneId === IDS.zones.forestEdge)!
));

function newPlayer(attackStyle: (typeof WEAPON_TYPES)[number]): RaidParticipant {
  const worn = [STARTER_LOADOUT.starterWeaponIds[attackStyle], STARTER_LOADOUT.tutorialOffHandTemplateId]
    .map((id) => items.find((item) => item.id === id)!.baseStats as Record<string, number>);
  const total = (stat: string) => worn.reduce((sum, stats) => sum + (stats[stat] ?? 0), 0);
  const attributes = {
    vitality: 0, strength: 0, dexterity: 0, intelligence: 0, luck: 0, evasion: 0, spirit: 0, speed: 0, perception: 0,
  };
  const levels = { meleeLevel: 1, rangedLevel: 1, evasionLevel: 1, magicLevel: 1, spirit: 0 };
  const maxHp = calculateMaxHp(
    { characterLevel: 1, vitalityLevel: 0, equipmentHealthBonus: total('health') },
    ORIGINAL_GAME_NUMBERS,
  );
  const maxStamina = calculateMaxStamina(levels, ORIGINAL_GAME_NUMBERS);
  const maxMana = calculateMaxMana(levels, ORIGINAL_GAME_NUMBERS);

  return {
    playerId: 'player',
    stats: buildPlayerCombatStats(maxHp, maxHp, { attackStyle, skillLevel: 1, attributes }, {
      attack: total('attack'),
      rangedPower: total('rangedPower'),
      magicPower: total('magicPower'),
      accuracy: total('accuracy'),
      armor: total('armor'),
      magicDefence: total('magicDefence'),
      health: total('health'),
      dodge: total('dodge'),
      critChance: total('critChance'),
      critDamage: total('critDamage'),
    }, ORIGINAL_GAME_NUMBERS),
    template: STARTER_LOADOUT.plan.actionIds.map((actionId, sortOrder) => ({ actionId, sortOrder })),
    actionDefinitions: BASE_ACTION_DEFINITIONS,
    hp: maxHp,
    maxHp,
    stamina: maxStamina,
    maxStamina,
    staminaRegenPerRound: calculateStaminaRegenPerRound(levels, ORIGINAL_GAME_NUMBERS),
    mana: maxMana,
    maxMana,
    manaRegenPerRound: calculateManaRegenPerRound(levels, ORIGINAL_GAME_NUMBERS),
    templateRound: 1,
    activeEffects: [],
    healTargetPlayerId: null,
    availablePotions: [],
  };
}

/** The moves of ordinary monsters, which start anywhere in them. */
const MOVES: BossTemplateAction[] = [
  { actionId: 'trash_attack', targetMode: 'single_target' },
  { actionId: 'trash_attack', targetMode: 'single_target' },
  { actionId: 'trash_heavy_blow', targetMode: 'single_target', isTelegraphed: true },
];

function buildMobs(): ExpeditionMobState[] {
  return firstFightMobs.map((mob, slot) => {
    const start = Math.floor(Math.random() * MOVES.length);
    return buildEncounterRaidMob(
      { slot, mobTemplateId: mob.id, role: 'trash', prefix: null, status: 'alive', room: 1 },
      { ...mob, actionTemplate: [...MOVES.slice(start), ...MOVES.slice(0, start)] },
    );
  });
}

function isWon(player: RaidParticipant): boolean {
  let mobs = buildMobs();
  let threatTable = initThreatTable([player.playerId]);

  for (let roundNumber = 1; mobs.length > 0 && player.hp > 0; roundNumber += 1) {
    const round = resolveRaidRound(
      { mobs, participants: [player], threatTable, roundNumber, numbers: ORIGINAL_GAME_NUMBERS, splashCascade: true },
      undefined,
      'pve_open_world',
    );
    const after = round.participantResults[0];
    mobs = round.mobsAfter;
    threatTable = round.threatTableAfter;
    player = {
      ...player,
      hp: after.hpAfter,
      stamina: after.staminaAfter,
      mana: after.manaAfter,
      templateRound: after.templateRoundAfter,
    };
  }

  return mobs.length === 0;
}

describe('the first fight of a new player', () => {
  // It is at least 99.7%, with the original numbers and with the newer rules for attributes alike. A change to combat,
  // gear or monsters must not turn it into a gamble.
  it.each(WEAPON_TYPES)('is as good as won with the ready-made plan and the %s weapon', (weaponType) => {
    const won = Array.from({ length: 300 }, () => isWon(newPlayer(weaponType))).filter(Boolean);

    expect(won.length).toBeGreaterThanOrEqual(290);
  });

  it('takes a plan of plain attacks that everybody has from the start', () => {
    for (const actionId of STARTER_LOADOUT.plan.actionIds) {
      expect(ALWAYS_AVAILABLE_ACTION_IDS.has(actionId), actionId).toBe(true);
      expect(BASE_ACTION_DEFINITIONS[actionId].category, actionId).toBe('offensive');
    }
  });

  it.each(WEAPON_TYPES)('is followed by headgear that fits the %s weapon', (weaponType) => {
    const weightClass = { melee: 'heavy', ranged: 'medium', magic: 'light' }[weaponType];
    const headgear = items.filter((item) => item.name === STARTER_LOADOUT.headgearNames[weaponType]);

    expect(headgear).toHaveLength(1);
    expect(headgear[0]).toMatchObject({ slot: 'head', requiredLevel: 1, weightClass });
  });
});
