import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeEncounterMobId } from '@pocketrealm/shared';
import type {
  DungeonFightView,
  DungeonLootItem,
  DungeonOverview,
  DungeonRunView,
  EncounterRoundSnapshot,
  MobTelegraphEntry,
} from '@pocketrealm/shared';
import * as api from '@/lib/api/dungeon';
import type { DungeonFightResponse } from '@/lib/api/dungeon';
import { Dungeon } from './Dungeon';

vi.mock('@/lib/api/dungeon');
vi.mock('@/components/common/FirstVisitHowTo', () => ({ FirstVisitHowTo: () => null }));

const ROUND_MS = 1200;
const player = { hp: 90, maxHp: 100, stamina: 60, maxStamina: 60, mana: 30, maxMana: 30 };
const gemstone: DungeonLootItem = { itemTemplateId: 'gem', name: 'Crude Gemstone', itemType: 'resource', quantity: 2 };
const turns = { currentTurns: 900, timeToCapMs: null, lastRegenAt: '2027-01-01T00:00:00.000Z' };
const wolves = [1, 2].map((slot) => ({
  mobId: makeEncounterMobId(slot), slot, name: slot === 1 ? 'Young Wolf' : 'Old Wolf', prefix: null, role: 'trash' as const, hp: 30, maxHp: 30,
}));
const fight: DungeonFightView = {
  rounds: [], byHand: false, nextAction: { actionId: 'light_attack', intendedActionId: 'light_attack' }, potions: {},
};

function run(overrides: Partial<DungeonRunView> = {}): DungeonRunView {
  return {
    week: '2026-12-28',
    level: 12,
    state: 'ready',
    depth: 0,
    player,
    bonuses: [],
    bonusOffer: [],
    loot: [],
    nextFloor: { floor: 1, mobFamilyName: 'Wolves', mobs: wolves, turnCost: 100 },
    fight: null,
    ...overrides,
  };
}

/** The same run after the first floor */
function afterFirstFloor(): DungeonRunView {
  return run({
    state: 'choosing',
    depth: 1,
    bonusOffer: ['keen_edge', 'stone_skin', 'second_wind'],
    loot: [gemstone],
    nextFloor: { floor: 2, mobFamilyName: 'Bandits', mobs: wolves, turnCost: 150 },
  });
}

function overview(overrides: Partial<DungeonOverview> = {}): DungeonOverview {
  return {
    week: '2026-12-28',
    weekEndsAt: '2027-01-04T00:00:00.000Z',
    run: null,
    ranking: [{ rank: 1, playerId: 'bot', username: 'Sabine', characterLevel: 23, isBot: true, depth: 16 }],
    ownRank: null,
    ...overrides,
  };
}

/** What a wolf announces */
function announces(wolf: (typeof wolves)[number], actionLabel: string): MobTelegraphEntry {
  return {
    mobId: wolf.mobId,
    mobName: wolf.name,
    actionId: 'trash_heavy_blow',
    actionLabel,
    targetMode: 'single_target',
    warningText: `${wolf.name} is preparing ${actionLabel}!`,
    damageType: 'physical',
    expectedDamage: 18,
  };
}

function round(roundNumber: number, wolfHp: number, telegraphs: MobTelegraphEntry[] = []): EncounterRoundSnapshot {
  return {
    roundNumber,
    log: {
      round: roundNumber,
      roomIndex: 0,
      phases: {
        playerAttacks: [{
          playerId: 'self', username: 'Ragnar', actionId: 'light_attack', actionLabel: 'Light Attack',
          targetMobId: wolves[0].mobId, targetMobName: 'Young Wolf', hit: true, crit: false, totalDamage: 15, staminaCost: 10, manaCost: 0,
        }],
        defences: [],
        mobActions: [],
        healing: [],
        effectTicks: [],
        outcome: { mobsAlive: 1, mobsKilled: 0, playersAlive: 1, playersKnockedOut: 0, roomCleared: false, wipe: false },
      },
      telegraphs,
    },
    mobStates: wolves.map(({ slot }) => ({ slot, hp: wolfHp, maxHp: 30, role: 'trash', alive: wolfHp > 0, activeEffects: [] })),
    playerState: { ...player, activeEffects: [] },
  };
}

function fightResult(overrides: Partial<DungeonFightResponse>): DungeonFightResponse {
  return {
    outcome: 'ongoing',
    floor: 1,
    initialMobs: wolves,
    rounds: [round(1, 15)],
    byHand: false,
    found: [],
    payout: null,
    run: null,
    skillXpGrants: [],
    ...overrides,
  };
}

async function renderDungeon(current: DungeonOverview, props: Partial<React.ComponentProps<typeof Dungeon>> = {}) {
  vi.mocked(api.getDungeon).mockResolvedValue({ data: current });
  const callbacks = { onSideEffects: vi.fn(), onPendingLoot: vi.fn(), setError: vi.fn(), onNavigateToRest: vi.fn() };
  await act(async () => {
    render(
      <Dungeon
        turns={1000}
        hpState={{ isRecovering: false, recoveryCost: null }}
        isOffline={false}
        templates={[]}
        unlockedActions={[]}
        onActivateTemplate={vi.fn()}
        {...callbacks}
        {...props}
      />,
    );
  });
  return callbacks;
}

const click = (name: string | RegExp) => act(async () => { fireEvent.click(screen.getByRole('button', { name })); });
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
/** What stands below the scene */
const caption = () => document.querySelector('[aria-live="polite"]')?.textContent;

describe('Dungeon', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.resetAllMocks();
  });

  it('shows the ranking with the player\'s own place, and goes in', async () => {
    vi.mocked(api.enterDungeon).mockResolvedValue({ data: { run: run() } });
    await renderDungeon(overview({
      ownRank: { rank: 72, playerId: 'me', username: 'Ragnar', characterLevel: 12, isBot: false, depth: 3 },
    }));
    expect(screen.getByText('Sabine')).toBeTruthy();
    expect(screen.getByText('#72')).toBeTruthy();

    await click('Enter the Dungeon');
    expect(screen.getByRole('heading', { name: 'Floor 1' })).toBeTruthy();
    expect(screen.getByText('This floor costs 100 turns.')).toBeTruthy();
  });

  it('says where the dungeon is if this server does not know it', async () => {
    vi.mocked(api.getDungeon).mockResolvedValue({ error: { code: 'NOT_FOUND', message: 'Not found' } });
    const setError = vi.fn();
    await act(async () => {
      render(
        <Dungeon
          turns={0}
          hpState={{ isRecovering: false, recoveryCost: null }}
          isOffline={false}
          templates={[]}
          unlockedActions={[]}
          onActivateTemplate={vi.fn()}
          onSideEffects={vi.fn()}
          onPendingLoot={vi.fn()}
          onNavigateToRest={vi.fn()}
          setError={setError}
        />,
      );
    });
    expect(screen.getByText(/not open on this backend yet/)).toBeTruthy();
    expect(setError).not.toHaveBeenCalled();
  });

  it('plays a fight of the template before it shows the loot, then goes on with a bonus', async () => {
    const cleared = fightResult({
      outcome: 'cleared', rounds: [round(1, 15), round(2, 0)], found: [gemstone], run: afterFirstFloor(), turns,
    });
    vi.mocked(api.finishDungeonFight).mockResolvedValue({ data: cleared });
    vi.mocked(api.takeDungeonBonus).mockResolvedValue({
      data: { run: { ...afterFirstFloor(), state: 'ready', bonuses: ['stone_skin'], bonusOffer: [] } },
    });
    const { onSideEffects } = await renderDungeon(overview({ run: run() }));

    await click(/^Auto-Resolve/);
    expect(onSideEffects).toHaveBeenCalledWith(cleared);
    expect(screen.getByText('Round 1 / 2')).toBeTruthy();
    expect(screen.queryByText('Crude Gemstone ×2')).toBeNull();

    await pass(ROUND_MS);
    expect(screen.getByText('Round 2 / 2')).toBeTruthy();
    await pass(ROUND_MS);
    expect(screen.getByText('Floor 1 Cleared!')).toBeTruthy();
    expect(screen.getAllByText('Crude Gemstone ×2')).toHaveLength(2);
    expect(screen.getByText('Bandits, 150 turns')).toBeTruthy();

    await click(/^Stone Skin/);
    expect(api.takeDungeonBonus).toHaveBeenCalledWith('stone_skin');
    expect(screen.getByRole('heading', { name: 'Floor 2' })).toBeTruthy();
    expect(within(screen.getByRole('list', { name: 'Your bonuses' })).getByText('Stone Skin')).toBeTruthy();
  });

  it('says how much less a bonus adds that the player already has', async () => {
    const bonuses = ['stone_skin', 'second_wind', 'stone_skin'] as const;
    await renderDungeon(overview({ run: { ...afterFirstFloor(), bonuses: [...bonuses] } }));

    expect(screen.getByRole('button', { name: /^Stone Skin.*You have it 2 times, so this one adds only 25% of that\.$/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Keen Edge.*more damage\.$/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Second Wind.*of your HP now\.$/ })).toBeTruthy();
  });

  it('shows what the monsters announce before the first round and after each one but the last', async () => {
    const [young, old] = wolves;
    vi.mocked(api.finishDungeonFight).mockResolvedValue({
      data: fightResult({
        outcome: 'cleared',
        telegraphs: [announces(young, 'Maul')],
        rounds: [round(1, 15, [announces(old, 'Heavy Blow')]), round(2, 0, [announces(young, 'Bite')])],
        run: afterFirstFloor(),
      }),
    });
    await renderDungeon(overview({ run: run() }));

    await click(/^Auto-Resolve/);
    expect(caption()).toBe('Young Wolf is preparing Maul!');
    await pass(ROUND_MS);
    expect(caption()).toBe('Round 1 / 2Light AttackOld Wolf is preparing Heavy Blow!');
    await pass(ROUND_MS);
    expect(caption()).toBe('Round 2 / 2Light Attack');
    expect(screen.queryByText('Floor 1 Cleared!')).toBeNull();
    await pass(ROUND_MS);
    expect(screen.getByText('Floor 1 Cleared!')).toBeTruthy();
  });

  it('shows at once what the monsters have announced in a fight by hand', async () => {
    const [young, old] = wolves;
    const begun = { ...fight, telegraphs: [announces(young, 'Maul')] };
    vi.mocked(api.startDungeonFight).mockResolvedValue({ data: { run: run({ state: 'fighting', fight: begun }), turns } });
    const rounds = [round(1, 15, [announces(old, 'Heavy Blow')]), round(2, 5)];
    vi.mocked(api.playDungeonRound).mockImplementation(async () => {
      const played = rounds.slice(0, vi.mocked(api.playDungeonRound).mock.calls.length);
      return { data: fightResult({ telegraphs: begun.telegraphs, run: run({ state: 'fighting', fight: { ...begun, rounds: played } }) }) };
    });
    const isCounterMarked = () => screen.queryByRole('button', { name: /^Counter, .*stops the announced attack$/ }) !== null;
    await renderDungeon(overview({ run: run() }));

    await click(/^Round by Round/);
    expect(caption()).toBe('Tap a monster to target it.Young Wolf is preparing Maul!');
    expect(isCounterMarked()).toBe(true);
    await click('Next Round: Light Attack');
    expect(caption()).toBe('Round 1Light AttackOld Wolf is preparing Heavy Blow!');
    expect(isCounterMarked()).toBe(true);
    await click('Next Round: Light Attack');
    await pass(ROUND_MS);
    expect(caption()).toBe('Round 2Light Attack');
    expect(isCounterMarked()).toBe(false);
  });

  it('sends a move of the player\'s own with its target, but not the one that the template plays anyway', async () => {
    vi.mocked(api.startDungeonFight).mockResolvedValue({ data: { run: run({ state: 'fighting', fight }), turns } });
    vi.mocked(api.playDungeonRound).mockImplementation(async ({ action }) => ({
      data: fightResult({ run: run({ state: 'fighting', fight: { ...fight, rounds: [round(1, 15)], byHand: Boolean(action) } }) }),
    }));
    await renderDungeon(overview({ run: run() }));

    await click(/^Round by Round/);
    await click('Next Round: Light Attack');
    expect(api.playDungeonRound).toHaveBeenLastCalledWith({ action: undefined, targetMobSlot: undefined });
    expect(screen.getByText(/Your template still earns 50% more loot/)).toBeTruthy();

    await click(/Old Wolf/);
    await click(/^Heavy Attack/);
    expect(api.playDungeonRound).toHaveBeenLastCalledWith({ action: 'heavy_attack', targetMobSlot: 2 });
    expect(screen.getByText(/You fight by hand/)).toBeTruthy();
  });

  it('can only run away from a fight that another website plays', async () => {
    vi.mocked(api.leaveDungeon).mockResolvedValue({ data: { payout: { loot: [], pendingLootSessionId: null } } });
    await renderDungeon(overview({ run: run({ state: 'fighting', depth: 4, loot: [gemstone], bonuses: ['safe_bag'] }) }));
    expect(screen.getByText(/began on another PocketRealm website/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Next Round/ })).toBeNull();

    await click('Run away');
    expect(screen.getByText(/costs 30% of your loot/)).toBeTruthy();
    await click('Run Away');
    expect(screen.getByText('You Ran Away')).toBeTruthy();
    expect(screen.getByText(/You cleared 4 floors/)).toBeTruthy();
  });

  it('asks what to keep only once the player has seen the defeat', async () => {
    const payout = { loot: [gemstone], pendingLootSessionId: 'session' };
    vi.mocked(api.finishDungeonFight).mockResolvedValue({ data: fightResult({ outcome: 'defeated', payout }) });
    const { onPendingLoot } = await renderDungeon(overview({ run: run({ depth: 2 }) }));

    await click(/^Auto-Resolve/);
    expect(onPendingLoot).not.toHaveBeenCalled();
    expect(screen.queryByText('Defeated')).toBeNull();

    await click('Skip');
    expect(onPendingLoot).toHaveBeenCalledExactlyOnceWith('session');
    expect(screen.getByText('Defeated')).toBeTruthy();

    await click('Back to the Entrance');
    expect(api.getDungeon).toHaveBeenCalledTimes(2);
  });

  it('asks what to keep also if the player leaves before the server answers', async () => {
    const payout = { loot: [gemstone], pendingLootSessionId: 'session' };
    vi.mocked(api.finishDungeonFight).mockResolvedValue({ data: fightResult({ outcome: 'defeated', payout }) });
    const { onPendingLoot } = await renderDungeon(overview({ run: run({ depth: 2 }) }));

    fireEvent.click(screen.getByRole('button', { name: /^Auto-Resolve/ }));
    cleanup();
    await act(async () => {});
    expect(onPendingLoot).toHaveBeenCalledExactlyOnceWith('session');
  });

  it('waits for turns without ending the run', async () => {
    await renderDungeon(overview({ run: run() }), { turns: 99 });
    expect(screen.getByRole('button', { name: /^Auto-Resolve/ })).toHaveProperty('disabled', true);
    expect(screen.getByText(/You have 99 turns, and this floor costs 100/)).toBeTruthy();
  });

  it('loads the run again after a request that the server refuses', async () => {
    vi.mocked(api.finishDungeonFight).mockResolvedValue({ error: { code: 'DUNGEON_CHANGED', message: 'Your run has changed' } });
    const { setError } = await renderDungeon(overview({ run: run() }));
    vi.mocked(api.getDungeon).mockResolvedValue({ data: overview({ run: afterFirstFloor() }) });

    await click(/^Auto-Resolve/);
    expect(setError).toHaveBeenLastCalledWith('Your run has changed');
    expect(screen.getByText('Take one bonus and go on')).toBeTruthy();
  });
});
