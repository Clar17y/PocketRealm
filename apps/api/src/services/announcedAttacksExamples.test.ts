import {
  announceMoves, calculateExpectedDamage, mobToTemplate, mobToTemplateCombatant, resolveParticipantActions, runTemplateCombat,
} from '@pocketrealm/game-engine';
import {
  makeEncounterMobId, ORIGINAL_GAME_NUMBERS, parseEncounterMobSlot,
  type BossActiveEffect, type BossTemplateAction, type CombatantStats, type CombatPotion, type CombatTemplateSlotData,
  type DamageType, type EncounterMobRole, type ExpeditionMobState, type MobTelegraphEntry, type MobTemplate,
  type RaidParticipant, type SpellAction,
} from '@pocketrealm/shared';
import { BASE_ACTION_DEFINITIONS } from '@pocketrealm/shared/constants/combatActionDefinitions';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@pocketrealm/database', () => ({ prisma: {}, Prisma: {} }));

import { resolveEncounterRoomCombat } from './encounterSiteCombatCore';
import { resolveEncounterRoleActionTemplate, startAtRandomMove } from './encounterSiteMobRoleService';

type Step = Omit<CombatTemplateSlotData, 'id' | 'sortOrder' | 'isReaction'>;
interface Template { slots: Step[]; reactions?: Step[] }

interface RoomMob extends Pick<
  MobTemplate, 'name' | 'damageType' | 'hp' | 'accuracy' | 'defence' | 'magicDefence' | 'evasion' | 'damageMin' | 'damageMax'
> {
  familyName: string;
  role: EncounterMobRole;
}

const FIGHTER = {
  stats: {
    hp: 160, maxHp: 160, attack: 0, accuracy: 28, defence: 28, magicDefence: 14, dodge: 10, evasion: 4,
    damageMin: 15, damageMax: 25, speed: 3, critChance: 0.02, critDamage: 0.1, damageType: 'physical',
  } satisfies CombatantStats,
  stamina: 130, maxStamina: 130, staminaRegenPerRound: 9.5,
  mana: 90, maxMana: 90, manaRegenPerRound: 6.25,
};

const POTIONS: Record<string, CombatPotion> = {
  health: { name: 'Minor Health Potion', healAmount: 50, templateId: 'health', potionType: 'hp' },
};

const RAT: RoomMob = {
  name: 'Giant Rat', familyName: 'Rats', role: 'trash', damageType: 'physical',
  hp: 44, accuracy: 22, defence: 8, magicDefence: 4, evasion: 6, damageMin: 10, damageMax: 16,
};
const WISP: RoomMob = { ...RAT, name: 'Marsh Wisp', familyName: 'Spirits', damageType: 'magic', hp: 32, damageMin: 11, damageMax: 17 };
const TREANT: RoomMob = {
  ...RAT, name: 'Young Treant', familyName: 'Treants', role: 'elite', hp: 92, defence: 20, damageMin: 12, damageMax: 18,
};
const ELITE_WISP: RoomMob = { ...WISP, role: 'elite', hp: 70 };
const WOLF: RoomMob = {
  ...RAT, name: 'Dire Wolf', familyName: 'Wolves', role: 'mini_boss', hp: 190, defence: 14, damageMin: 13, damageMax: 21,
};
const SPIRIT: RoomMob = { ...WOLF, name: 'Wailing Spirit', familyName: 'Spirits', damageType: 'magic', hp: 150, magicDefence: 20 };

const LONE_MOB: Omit<MobTemplate, 'spellPattern'> = {
  id: 'mob', name: 'Bone Mage', zoneId: 'zone', level: 9, hp: 170, accuracy: 24, defence: 14, magicDefence: 18, evasion: 7,
  damageMin: 11, damageMax: 19, xpReward: 40, encounterWeight: 1, damageType: 'physical',
};
const FIREBALL: SpellAction = { round: 2, name: 'Fireball', damage: 9 };
const BONE_SHIELD: SpellAction = { round: 4, name: 'Bone Shield', effects: [{ stat: 'defence', modifier: 10, duration: 3 }] };
const SHADOW_BOLT: SpellAction = { round: 5, name: 'Shadow Bolt', damage: 6 };
const MENDING: SpellAction = { round: 3, name: 'Mending', heal: 12 };

const RAID_BOSS_MOVES: BossTemplateAction[] = [
  { actionId: 'boss_execution_strike', targetMode: 'single_target', isTelegraphed: true },
  { actionId: 'boss_venom_cloud', targetMode: 'aoe', isTelegraphed: true },
  { actionId: 'boss_enrage', targetMode: 'single_target', isTelegraphed: true },
  { actionId: 'boss_physical_attack', targetMode: 'single_target' },
];

const ATTACKS: Step[] = ['heavy_attack', 'normal_attack', 'normal_attack', 'light_attack'].map((actionId) => ({ actionId }));
const COUNTER: Step = { actionId: 'counter', condition: { type: 'physical_announced', threshold: 10 } };
const WARD: Step = { actionId: 'ward', condition: { type: 'magic_announced', threshold: 10 } };
const DRINK: Step = { actionId: 'use_hp_potion', condition: { type: 'resource_below', resource: 'hp', threshold: 50 } };
const FINISH: Step = { actionId: 'light_attack', condition: { type: 'target_hp_below', threshold: 30 } };
const SWEEP: Step = { actionId: 'cleave', condition: { type: 'enemies_at_least', threshold: 3 } };

/** The random numbers of Rattle and Blood, so that they can play the same fights */
function rollFrom(seed: number): { draws: number } {
  const dice = { draws: 0 };
  let state = seed;
  vi.spyOn(Math, 'random').mockImplementation(() => {
    dice.draws++;
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 2 ** 32;
  });
  return dice;
}

/** In the form in which the database returns a template: first the reactions, then the slots */
function toSteps({ slots, reactions = [] }: Template): CombatTemplateSlotData[] {
  return [
    ...reactions.map((step, sortOrder) => ({ ...step, id: `reaction-${sortOrder}`, sortOrder, isReaction: true })),
    ...slots.map((step, sortOrder) => ({ ...step, id: `slot-${sortOrder}`, sortOrder })),
  ];
}

function makeParticipant(template: Template, changes: Partial<RaidParticipant> = {}): RaidParticipant {
  return {
    ...FIGHTER,
    playerId: 'player', hp: FIGHTER.stats.hp, maxHp: FIGHTER.stats.maxHp, template: toSteps(template), templateRound: 1,
    actionDefinitions: BASE_ACTION_DEFINITIONS, activeEffects: [], healTargetPlayerId: null, availablePotions: [],
    ...changes,
  };
}

function makeMob(
  { name, role, familyName: _familyName, ...stats }: RoomMob,
  slot: number,
  actionTemplate: BossTemplateAction[],
): ExpeditionMobState {
  return {
    id: makeEncounterMobId(slot), mobTemplateId: name, name, prefix: null, role, hp: stats.hp, maxHp: stats.hp,
    stats: { ...stats, maxHp: stats.hp, attack: stats.accuracy, dodge: 0, speed: 10 }, actionTemplate, activeEffects: [],
  };
}

const movesOf = ({ role, damageType, familyName, name }: RoomMob) =>
  resolveEncounterRoleActionTemplate({ role, damageType, familyName, mobName: name });
const showWarning = ({ mobId, actionId, damageType, expectedDamage }: MobTelegraphEntry) =>
  [parseEncounterMobSlot(mobId), actionId, damageType, expectedDamage];
const showEffects = (effects: readonly BossActiveEffect[]) => effects.map(({ name, roundsRemaining }) => [name, roundsRemaining]);

function playRoom({ seed, mobs: roomMobs, potions = [], stamina = FIGHTER.stamina, ...template }: Template & {
  seed: number; mobs: RoomMob[]; potions?: string[]; stamina?: number;
}) {
  const dice = rollFrom(seed);
  const mobs = roomMobs.map((mob, slot) => makeMob(mob, slot, startAtRandomMove(movesOf(mob), mob.role)));
  const participant = makeParticipant(template, { stamina, availablePotions: potions.map((name) => POTIONS[name]) });
  const announced = announceMoves(mobs, 1, participant).map(showWarning);
  const { outcome, rounds } = resolveEncounterRoomCombat(participant, mobs, ORIGINAL_GAME_NUMBERS);

  return {
    seed, stamina, potions, ...template, mobs: roomMobs,
    firstMoves: mobs.map(({ actionTemplate }) => actionTemplate[0].actionId),
    announced, outcome, draws: dice.draws,
    rounds: rounds.map(({ log: { phases, telegraphs }, playerState, mobStates }) => ({
      tooTiredFor: phases.playerAttacks.flatMap((entry) => (entry.entryType === 'exhausted' ? [entry.intendedActionId] : [])),
      attacks: phases.playerAttacks.flatMap((entry) => (
        'hit' in entry ? [[entry.actionId, parseEncounterMobSlot(entry.targetMobId!), entry.totalDamage ?? 0]] : []
      )),
      defences: phases.defences.map(({ actionId }) => actionId),
      healed: phases.healing.map(({ amountHealed }) => amountHealed),
      moves: phases.mobActions.map(({ mobId, actionId, targets: [target] }) => [
        parseEncounterMobSlot(mobId), actionId, ...(target ? [target.blocked ? 'blocked' : target.dodged ? 'dodged' : target.damageTaken] : []),
      ]),
      player: [playerState.hp, playerState.stamina, playerState.mana],
      playerEffects: showEffects(playerState.activeEffects),
      mobs: mobStates.map(({ hp }) => hp),
      mobEffects: mobStates.flatMap(({ slot, activeEffects }) => showEffects(activeEffects).map((effect) => [slot, ...effect])),
      announced: telegraphs.map(showWarning),
    })),
  };
}

function playSingleFight({ seed, spells = [], potions = [], ...template }: Template & {
  seed: number; spells?: SpellAction[]; potions?: string[];
}) {
  const dice = rollFrom(seed);
  const mob = mobToTemplateCombatant({ ...LONE_MOB, spellPattern: spells });
  const player = { ...FIGHTER, id: 'player', name: 'Player', template: toSteps(template), actionDefinitions: BASE_ACTION_DEFINITIONS };
  const { outcome, log } = runTemplateCombat(player, mob, { potions: potions.map((name) => POTIONS[name]) });

  return {
    seed, potions, ...template, spells, outcome, draws: dice.draws,
    rounds: Array.from({ length: log[log.length - 1].round }, (_, index) => {
      const entries = log.filter(({ round }) => round === index + 1);
      const last = entries[entries.length - 1];
      const chosen = entries.find(({ combatantAAction }) => combatantAAction);
      return {
        announced: entries.flatMap(({ actionName, announcement }) => (
          announcement ? [actionName, announcement.damageType, announcement.expectedDamage] : []
        )),
        player: chosen?.combatantAAction,
        mob: chosen?.combatantBAction,
        hp: [last.combatantAHpAfter, last.combatantBHpAfter],
        staminaAndMana: [last.combatantAStaminaAfter, last.combatantAManaAfter],
      };
    }),
  };
}

interface Sight {
  /** HP, maximum HP and highest damage of each enemy that is alive */
  enemies: [number, number, number][];
  /** Index of the enemy, kind and expected damage */
  announced?: [number, DamageType, number][];
}

/** What a template does in a round, before anything is rolled */
function choose(example: Template & Sight & {
  round?: number; hp?: number; stamina?: number; mana?: number; effects?: string[]; potions?: string[]; targetByHand?: number;
}) {
  const { enemies, announced = [], round = 1, effects = [], potions = [], targetByHand } = example;
  const participant = makeParticipant(example, {
    activeEffects: effects.map((stat) => ({ name: stat, stat, modifier: 0, roundsRemaining: 2 })),
    availablePotions: potions.map((name) => POTIONS[name]),
  });
  const state: Parameters<typeof resolveParticipantActions>[1][number] = {
    playerId: 'player', hp: example.hp ?? participant.hp, stamina: example.stamina ?? participant.stamina,
    mana: example.mana ?? participant.mana, templateRound: round, healingDone: 0, actionId: '', wasExhausted: false, actionDef: null,
  };
  resolveParticipantActions([participant], [state], [{
    enemies: enemies.map(([hp, maxHp, damageMax], index) => ({ id: String(index), hp, maxHp, stats: { damageMax } })),
    announcements: announced.map(([index, damageType, expectedDamage]) => ({ mobId: String(index), damageType, expectedDamage })),
    targetId: targetByHand === undefined ? null : String(targetByHand),
  }]);
  return { ...example, action: state.actionId, aim: state.aim, tooTired: state.wasExhausted };
}

const ROOM: Sight['enemies'] = [[40, 44, 15], [12, 44, 15], [90, 92, 27]];

function makeExamples() {
  return {
    fighter: [FIGHTER],
    lonelyMob: [LONE_MOB],
    movesInRooms: [RAT, WISP, TREANT, ELITE_WISP, WOLF, SPIRIT].map((mob) => {
      const moves = movesOf(mob);
      const startWith = (number: number) => moves.indexOf(startAtRandomMove(moves, mob.role, () => number)[0]);
      return {
        name: mob.name, familyName: mob.familyName, role: mob.role, damageType: mob.damageType,
        moves: moves.map(({ actionId }) => actionId),
        announced: moves.flatMap(({ isTelegraphed }, index) => (isTelegraphed ? [index] : [])),
        // The ordinary monsters have the same light move twice
        firstByRandomNumber: [0, 0.24, 0.26, 0.34, 0.49, 0.51, 0.67, 0.76, 0.9999]
          .filter((number) => mob.role !== 'trash' || number > 0.66 || number === 0)
          .map((number) => [number, startWith(number)]),
      };
    }),
    movesInSingleFights: [[], [FIREBALL], [BONE_SHIELD], [FIREBALL, BONE_SHIELD, SHADOW_BOLT]].flatMap((spells) => (
      [0, 0.34, 0.67].map((randomNumber) => {
        const moves = mobToTemplate({ ...LONE_MOB, spellPattern: spells }, [], () => randomNumber);
        return {
          spells, randomNumber,
          moves: moves.map(({ actionId }) => actionId),
          announced: moves.flatMap(({ isTelegraphed }, index) => (isTelegraphed ? [index] : [])),
        };
      })
    )),
    expectedDamage: [[9, 15, 1.6, 28], [11, 17, 1.6, 14], [10, 15, 1.6, 0], [1, 1, 0.7, 0], [13, 20, 2.1, 300]]
      .map(([damageMin, damageMax, multiplier, defence]) => ({
        damageMin, damageMax, multiplier, defence,
        expectedDamage: calculateExpectedDamage({ damageMin, damageMax }, multiplier, defence),
      })),
    raidWarnings: [1, 2, 3, 4, 5].flatMap((round) => [true, false].map((hasAttention) => ({
      moves: RAID_BOSS_MOVES, round, hasAttention,
      announced: announceMoves([makeMob(WOLF, 0, RAID_BOSS_MOVES)], round, makeParticipant({ slots: ATTACKS }), hasAttention).map(showWarning),
    }))),
    choices: [
      // The announced damage of one kind is added up and compared with a part of 160 HP
      choose({ slots: ATTACKS, reactions: [COUNTER, WARD], enemies: ROOM, announced: [[0, 'physical', 16]] }),
      choose({ slots: ATTACKS, reactions: [COUNTER, WARD], enemies: ROOM, announced: [[0, 'physical', 15]] }),
      choose({ slots: ATTACKS, reactions: [COUNTER, WARD], enemies: ROOM, announced: [[0, 'physical', 8], [1, 'physical', 8]] }),
      choose({ slots: ATTACKS, reactions: [COUNTER, WARD], enemies: ROOM, announced: [[0, 'physical', 15], [1, 'magic', 16]] }),
      choose({ slots: ATTACKS, reactions: [{ actionId: 'counter', condition: { type: 'physical_announced', threshold: 0 } }], enemies: ROOM }),
      // The first reaction that applies and that the player can pay for
      choose({ slots: ATTACKS, reactions: [SWEEP, COUNTER], enemies: ROOM, announced: [[0, 'physical', 30]] }),
      choose({ slots: ATTACKS, reactions: [SWEEP, COUNTER], enemies: ROOM.slice(1), announced: [[0, 'physical', 30]] }),
      choose({ slots: ATTACKS, reactions: [COUNTER, SWEEP], enemies: ROOM, announced: [[0, 'physical', 30]], stamina: 34 }),
      choose({ slots: ATTACKS, reactions: [COUNTER, SWEEP], enemies: ROOM, announced: [[0, 'physical', 30]], stamina: 29 }),
      // The slots go on counting while reactions play
      choose({ slots: ATTACKS, reactions: [COUNTER], enemies: ROOM, round: 8 }),
      // The HP of the target depends on the aim of the reaction, and on a target chosen by hand
      choose({ slots: ATTACKS, reactions: [FINISH], enemies: ROOM }),
      choose({ slots: ATTACKS, reactions: [{ ...FINISH, aim: 'strongest' }], enemies: ROOM }),
      choose({ slots: ATTACKS, reactions: [{ ...FINISH, aim: 'announcing' }], enemies: ROOM, announced: [[0, 'physical', 30]] }),
      choose({ slots: ATTACKS, reactions: [FINISH], enemies: ROOM, targetByHand: 2 }),
      // A slot keeps its aim for both of its actions
      choose({ slots: [{ ...DRINK, actionId: 'normal_attack', thenActionId: 'power_strike', aim: 'strongest' }], enemies: ROOM, hp: 60 }),
      // Without a potion to drink the template does what it would do without the reaction, or the other action of the slot
      choose({ slots: ATTACKS, reactions: [DRINK], enemies: ROOM, hp: 60, potions: ['health'] }),
      choose({ slots: ATTACKS, reactions: [DRINK], enemies: ROOM, hp: 60 }),
      choose({ slots: ATTACKS, reactions: [DRINK, SWEEP], enemies: ROOM, hp: 60, potions: ['health'], effects: ['potionSickness'] }),
      choose({ slots: [{ ...DRINK, actionId: 'normal_attack', thenActionId: 'use_hp_potion', aim: 'strongest' }], enemies: ROOM, hp: 60 }),
      choose({ slots: [{ actionId: 'use_hp_potion' }], reactions: [DRINK], enemies: ROOM, hp: 60 }),
      // Pinned, or too tired for everything
      choose({ slots: ATTACKS, reactions: [COUNTER], enemies: ROOM, announced: [[0, 'physical', 30]], effects: ['pinned'] }),
      choose({ slots: ATTACKS, reactions: [COUNTER], enemies: ROOM, announced: [[0, 'physical', 30]], stamina: 9 }),
    ],
    rooms: [
      playRoom({ seed: 1, slots: ATTACKS, mobs: [RAT, RAT, RAT] }),
      playRoom({ seed: 2, slots: ATTACKS, reactions: [COUNTER, WARD, FINISH, SWEEP], mobs: [RAT, WISP, RAT, WISP] }),
      playRoom({
        seed: 3, slots: [{ actionId: 'power_strike', aim: 'strongest' }, { actionId: 'normal_attack', aim: 'announcing' }],
        reactions: [COUNTER], mobs: [RAT, RAT, TREANT],
      }),
      playRoom({ seed: 4, slots: ATTACKS, reactions: [DRINK, COUNTER], mobs: [WOLF], potions: ['health'] }),
      playRoom({ seed: 5, slots: ATTACKS, reactions: [WARD, DRINK], mobs: [WISP, SPIRIT], potions: ['health', 'health'] }),
      playRoom({ seed: 6, slots: ATTACKS, reactions: [WARD, COUNTER], mobs: [RAT, ELITE_WISP], stamina: 30 }),
    ],
    singleFights: [
      playSingleFight({ seed: 1, slots: ATTACKS }),
      playSingleFight({ seed: 2, slots: ATTACKS, reactions: [COUNTER, WARD], spells: [FIREBALL, BONE_SHIELD, SHADOW_BOLT] }),
      playSingleFight({ seed: 3, slots: ATTACKS, reactions: [DRINK, WARD, FINISH], spells: [FIREBALL, MENDING], potions: ['health'] }),
      playSingleFight({ seed: 4, slots: [{ actionId: 'crippling_shot' }, { actionId: 'enfeeble' }, ...ATTACKS] }),
    ],
  };
}

afterEach(() => vi.restoreAllMocks());

/**
 * Rattle and Blood test themselves with this file, see docs/reference/announced-attacks.md. `vitest -u` writes it anew,
 * but whatever changes in it has to change on those servers too.
 */
describe('the examples of announced attacks for all servers', () => {
  it('show what this server does', async () => {
    const withoutEmptyLists = (_key: string, value: unknown) => (Array.isArray(value) && value.length === 0 ? undefined : value);
    const lists = Object.entries(makeExamples()).map(([name, entries]) => (
      `  ${JSON.stringify(name)}: [\n${entries.map((entry) => `    ${JSON.stringify(entry, withoutEmptyLists)}`).join(',\n')}\n  ]`
    ));
    await expect(`{\n${lists.join(',\n')}\n}\n`).toMatchFileSnapshot('announcedAttacksExamples.json');
  });
});
