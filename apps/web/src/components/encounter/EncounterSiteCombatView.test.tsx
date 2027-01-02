import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeEncounterMobId } from '@pocketrealm/shared';
import type { CombatTemplateData, ExpeditionRoundLog, MobTelegraphEntry } from '@pocketrealm/shared';
import type {
  ChestReward, EncounterAutoResolveResponse, EncounterManualRoundResponse, EncounterRoundSnapshot, EncounterStartRoomResponse,
} from '@/lib/api/combat';
import { EncounterSiteCombatView } from './EncounterSiteCombatView';

const scrollIntoView = vi.fn();
const playerState = { hp: 80, maxHp: 100, stamina: 50, maxStamina: 60, mana: 10, maxMana: 20, activeEffects: [] };
const wolf = {
  id: makeEncounterMobId(1), name: 'Young Wolf', prefix: 'tough', role: 'trash' as const, hp: 30, maxHp: 30, activeEffects: [],
};
const scout = { ...wolf, id: makeEncounterMobId(2), name: 'Bandit Scout', prefix: null };
const cleave: MobTelegraphEntry = {
  mobId: scout.id,
  mobName: 'Bandit Scout',
  actionId: 'x',
  actionLabel: 'Cleave',
  targetMode: 'aoe',
  warningText: 'Bandit Scout is preparing Cleave!',
};
const bite: MobTelegraphEntry = { ...cleave, mobId: wolf.id, actionLabel: 'Bite', warningText: 'Tough Young Wolf is preparing Bite!' };

function log(round: number): ExpeditionRoundLog {
  return {
    round,
    roomIndex: 0,
    phases: {
      playerAttacks: [{
        playerId: 'p1',
        username: 'Ragnar',
        actionId: 'power_strike',
        actionLabel: 'Power Strike',
        targetMobId: wolf.id,
        targetMobName: 'Tough Young Wolf',
        hit: true,
        crit: false,
        totalDamage: 30,
        staminaCost: 5,
        manaCost: 0,
      }],
      defences: [],
      mobActions: [],
      healing: [],
      effectTicks: [],
      outcome: { mobsAlive: 1, mobsKilled: 1, playersAlive: 1, playersKnockedOut: 0, roomCleared: false, wipe: false },
    },
    telegraphs: round === 1 ? [cleave] : [],
  };
}

function snapshot(round: number, mobsAlive: number[]): EncounterRoundSnapshot {
  return {
    mobStates: mobsAlive.map((slot) => ({ slot, hp: 12, maxHp: 30, role: 'trash', activeEffects: [] })),
    playerState,
    log: log(round),
  } as unknown as EncounterRoundSnapshot;
}

const result: EncounterAutoResolveResponse = {
  outcome: 'cleared',
  rounds: [snapshot(1, [2]), snapshot(2, [])],
  // In a started room the server puts the prefix in front of the name.
  initialMobs: [
    { mobId: wolf.id, slot: 1, name: 'Tough Young Wolf', prefix: 'tough', role: 'trash', hp: 30, maxHp: 30 },
    { mobId: scout.id, slot: 2, name: 'Bandit Scout', prefix: null, role: 'trash', hp: 30, maxHp: 30 },
  ],
};

const goldenChest: ChestReward = {
  rarity: 'rare',
  materials: [{ itemTemplateId: 'hide', name: 'Wolf Hide', quantity: 3 }],
  recipe: { recipeId: 'r1', name: 'Wolfhide Boots' },
};

/** A room that has just begun, with a template that attacks next */
const started: EncounterStartRoomResponse = {
  currentRoom: 1,
  totalRooms: 2,
  mobs: result.initialMobs,
  playerState,
  roundNumber: 0,
  roundLogs: [],
  telegraphs: [bite],
  byHand: false,
  nextAction: { actionId: 'light_attack', intendedActionId: 'light_attack' },
  potions: {},
};

/** A round that leaves the given monsters standing */
function playedRound(round: number, mobsAlive: number[], changes: Partial<EncounterManualRoundResponse> = {}): EncounterManualRoundResponse {
  return {
    roundNumber: round,
    roundLog: log(round),
    mobStates: snapshot(round, mobsAlive).mobStates,
    playerState,
    outcome: 'ongoing',
    siteCleared: false,
    byHand: false,
    nextAction: { actionId: 'heavy_attack', intendedActionId: 'heavy_attack' },
    potions: {},
    ...changes,
  };
}

async function click(name: string | RegExp) {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name })); });
}

function renderRoom(props: Partial<React.ComponentProps<typeof EncounterSiteCombatView>> = {}) {
  const { container } = render(
    <EncounterSiteCombatView
      siteId="site"
      siteName="Wolf Den"
      zoneName="Deep Forest"
      mobFamilyName="Wolves"
      currentRoom={1}
      totalRooms={2}
      initialMobs={[wolf, scout]}
      playerState={playerState}
      templates={[]}
      unlockedActions={[]}
      onAutoResolve={vi.fn(async () => result)}
      onStartRoom={vi.fn()}
      onResolveRound={vi.fn()}
      onAbandon={vi.fn()}
      onAdvanceRoom={vi.fn()}
      onComplete={vi.fn()}
      onPendingLoot={vi.fn()}
      onActivateTemplate={vi.fn()}
      setError={vi.fn()}
      {...props}
    />,
  );
  /** All who stand on the stage, and the chest, without the pictures of their moves. */
  const monsters = () => [...container.querySelectorAll('section[aria-label="Fight"] img:not(.stage-sign *, [aria-live] *)')]
    .map((image) => image.getAttribute('src'));
  const caption = () => container.querySelector('[aria-live="polite"]')?.textContent;
  const warnings = () => container.querySelectorAll('.stage-preparing').length;
  const roomsDone = () => screen.getAllByRole('progressbar')[0].getAttribute('aria-valuenow');
  return { monsters, caption, warnings, roomsDone };
}

describe('EncounterSiteCombatView', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Element.prototype.scrollIntoView = scrollIntoView;
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('keeps the picture of a monster whose name carries its prefix once the fight has begun', async () => {
    const { monsters } = renderRoom();
    const before = monsters();
    expect(before).toEqual([
      '/assets/monsters/tough/monster_young_wolf-pixelated-128.webp',
      '/assets/monsters/monster_bandit_scout-pixelated-128.webp',
    ]);

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Auto-Resolve/ })); });
    expect(monsters()).toEqual(before);
  });

  it('plays the rounds, warns of an announced attack and then shows the result', async () => {
    const { caption, warnings, roomsDone } = renderRoom();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Auto-Resolve/ })); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1100); });

    expect(caption()).toBe('Round 1 / 2Power StrikeBandit Scout is preparing Cleave!');
    expect(warnings()).toBe(1);

    await act(async () => { await vi.advanceTimersByTimeAsync(1100); });
    expect(caption()).toBe('Round 2 / 2Power Strike');
    expect(warnings()).toBe(0);
    expect(roomsDone()).toBe('0');

    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    expect(roomsDone()).toBe('1');
    const button = screen.getByRole('button', { name: 'Continue to Room 2' });
    expect((scrollIntoView.mock.contexts.at(-1) as HTMLElement).contains(button)).toBe(true);
  });

  it('shows what is announced for the first round before it plays that round', async () => {
    const { caption, warnings } = renderRoom({ onAutoResolve: async () => ({ ...result, telegraphs: [bite, cleave] }) });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Auto-Resolve/ })); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1100); });

    expect(caption()).toBe('2 monsters are preparing strong attacks!');
    expect(warnings()).toBe(2);

    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    expect(caption()).toContain('Round 1 / 2');
  });

  it('warns in a fight round by round from the start', async () => {
    const { caption, warnings } = renderRoom({ onStartRoom: async () => started });
    await click(/^Round by Round/);
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });

    expect(caption()).toBe('Tap a monster to target it.Tough Young Wolf is preparing Bite!');
    expect(warnings()).toBe(1);
  });

  it('plays the template\'s moves until the player makes one of their own', async () => {
    const onResolveRound = vi.fn()
      .mockResolvedValueOnce(playedRound(1, [1, 2]))
      .mockResolvedValueOnce(playedRound(2, [1, 2], { byHand: true }));
    renderRoom({ onStartRoom: async () => started, onResolveRound });
    await click(/^Round by Round/);

    await click('Next Round: Light Attack');
    expect(onResolveRound).toHaveBeenLastCalledWith({});
    expect(screen.getByText(/^Your template still earns 50% more loot/)).toBeTruthy();

    await click(/^Counter/);
    expect(onResolveRound).toHaveBeenLastCalledWith({ action: 'counter' });
    expect(screen.getByText('You fight by hand, so this room pays its ordinary loot.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Next Round: Heavy Attack' })).toBeTruthy();
  });

  it('aims at the monster that the player has tapped, as long as it lives', async () => {
    const onResolveRound = vi.fn()
      .mockResolvedValueOnce(playedRound(1, [1, 2]))
      .mockResolvedValueOnce(playedRound(2, [1]))
      .mockResolvedValueOnce(playedRound(3, [1]));
    renderRoom({ onStartRoom: async () => started, onResolveRound });
    expect(screen.queryByRole('button', { name: /^Target/ })).toBeNull();
    await click(/^Round by Round/);

    await click('Target Bandit Scout');
    for (let round = 1; round <= 3; round += 1) await click(/^Next Round/);

    expect(onResolveRound.mock.calls.map(([choice]) => choice.targetMobSlot)).toEqual([2, 2, undefined]);
  });

  it('leaves the rest to the template and only plays what has not been on the stage', async () => {
    const { caption } = renderRoom({
      onStartRoom: async () => started,
      onResolveRound: async () => playedRound(1, [2]),
    });
    await click(/^Round by Round/);
    await click(/^Next Round/);
    await click('Auto-Resolve the Rest');
    await act(async () => { await vi.advanceTimersByTimeAsync(1100); });
    expect(caption()).toBe('Round 2 / 2Power Strike');

    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    expect(screen.getByText(/^2 rounds/)).toBeTruthy();
  });

  it('asks for the next move again after a change of the template', async () => {
    const templates = ['Brawler', 'Guardian'].map((name, index) => ({ id: name, name, isActive: index === 0 })) as CombatTemplateData[];
    const onActivateTemplate = vi.fn();
    const onStartRoom = vi.fn()
      .mockResolvedValueOnce(started)
      .mockResolvedValueOnce({ ...started, nextAction: { actionId: 'defend', intendedActionId: 'defend' } });
    renderRoom({ templates, onActivateTemplate, onStartRoom });
    await click(/^Round by Round/);

    await act(async () => { fireEvent.change(screen.getByLabelText('Template'), { target: { value: 'Guardian' } }); });

    expect(onActivateTemplate).toHaveBeenCalledWith('Guardian');
    expect(screen.getByRole('button', { name: 'Next Round: Defend' })).toBeTruthy();
  });

  it('offers no moves on a server that does not know them yet', async () => {
    const { nextAction: _nextAction, byHand: _byHand, potions: _potions, ...olderAnswer } = started;
    const onResolveRound = vi.fn(async () => ({ ...playedRound(1, [1, 2]), nextAction: undefined }));
    renderRoom({ onStartRoom: async () => olderAnswer, onResolveRound });
    await click(/^Round by Round/);

    expect(screen.queryByRole('group', { name: 'Your own move' })).toBeNull();
    await click('Next Round');
    expect(onResolveRound).toHaveBeenCalledWith({});
    expect(screen.getByRole('button', { name: 'Next Round' })).toBeTruthy();
  });

  it('brings the chest once the last monster has fallen, and shows its contents once it is open', async () => {
    const onComplete = vi.fn();
    const { monsters } = renderRoom({
      onAutoResolve: async () => ({ ...result, outcome: 'site_cleared', chestReward: goldenChest }),
      onComplete,
    });
    await click(/Auto-Resolve/);
    await act(async () => { await vi.advanceTimersByTimeAsync(2300); });
    expect(monsters()).toHaveLength(2);

    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    expect(monsters()).toEqual(['/assets/chests/chest_gold-pixelated-128.webp']);
    expect(screen.queryByText('Wolf Hide')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Done' })).toBeNull();

    await click('Open the Chest');
    expect(monsters()).toEqual(['/assets/chests/chest_gold_open-pixelated-128.webp']);
    for (const text of ['Rare Chest', 'Wolf Hide', 'x3', 'Recipe: Wolfhide Boots']) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open the Chest' })).toBeNull();
    const button = screen.getByRole('button', { name: 'Done' });
    expect((scrollIntoView.mock.contexts.at(-1) as HTMLElement).contains(button)).toBe(true);

    await click('Done');
    expect(onComplete).toHaveBeenCalledWith('cleared');
  });

  it('gives the last blow by hand its time before the chest comes', async () => {
    renderRoom({
      onStartRoom: async () => started,
      onResolveRound: async () => playedRound(1, [], { outcome: 'site_cleared', siteCleared: true, chestReward: goldenChest }),
    });
    await click(/^Round by Round/);
    await click(/^Next Round/);
    await act(async () => { await vi.advanceTimersByTimeAsync(1100); });
    expect(screen.queryByRole('button', { name: 'Open the Chest' })).toBeNull();

    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    expect(screen.getByRole('button', { name: 'Open the Chest' })).toBeTruthy();
  });

  it('asks what to keep of too much loot only after the player has left the chest', async () => {
    const onPendingLoot = vi.fn();
    renderRoom({
      onAutoResolve: async () => ({ ...result, outcome: 'site_cleared', chestReward: goldenChest, pendingLootSessionId: 'loot-1' }),
      onPendingLoot,
    });
    await click(/Auto-Resolve/);
    await click('Skip');
    await click('Open the Chest');
    expect(screen.getByText(/^Your backpack has no room for all of it/)).toBeTruthy();
    expect(onPendingLoot).not.toHaveBeenCalled();

    cleanup();
    expect(onPendingLoot.mock.calls).toEqual([['loot-1']]);
  });

  it('asks what to keep also if the player leaves before the server answers', async () => {
    const cleared = { outcome: 'site_cleared', chestReward: goldenChest, pendingLootSessionId: 'loot-1' } as const;
    const onPendingLoot = vi.fn();
    const leaveAfter = async (name: RegExp) => {
      fireEvent.click(screen.getByRole('button', { name }));
      cleanup();
      await act(async () => {});
    };

    renderRoom({ onPendingLoot, onAutoResolve: async () => ({ ...result, ...cleared }) });
    await leaveAfter(/Auto-Resolve/);
    expect(onPendingLoot.mock.calls).toEqual([['loot-1']]);

    renderRoom({ onPendingLoot, onStartRoom: async () => ({ ...started, ...cleared, siteAutoCleared: true }) });
    await leaveAfter(/^Round by Round/);
    expect(onPendingLoot).toHaveBeenCalledTimes(2);

    renderRoom({
      onPendingLoot,
      onStartRoom: async () => started,
      onResolveRound: async () => playedRound(1, [], { ...cleared, siteCleared: true }),
    });
    await click(/^Round by Round/);
    await leaveAfter(/^Next Round/);
    expect(onPendingLoot).toHaveBeenCalledTimes(3);
  });

  it('shows the chest if all monsters have left before the fight', async () => {
    // Nothing else is in the server's answer then.
    const empty = { siteAutoCleared: true, chestReward: { ...goldenChest, rarity: 'common' } } as unknown as EncounterStartRoomResponse;
    const { monsters } = renderRoom({ onStartRoom: async () => empty });
    await click(/^Round by Round/);
    expect(monsters()).toEqual(['/assets/chests/chest_wood-pixelated-128.webp']);

    await click('Open the Chest');
    expect(screen.getByText('Common Chest')).toBeTruthy();
  });

  it('abandons the site only after a second look', async () => {
    const onAbandon = vi.fn();
    const onComplete = vi.fn();
    renderRoom({ onAbandon, onComplete });
    await click('Abandon this site');
    expect(onAbandon).not.toHaveBeenCalled();

    await click('Abandon');
    expect(onAbandon).toHaveBeenCalledOnce();
    expect(onComplete).toHaveBeenCalledWith('abandoned');
  });

  it('gives a new player nothing to choose in their first fight', () => {
    renderRoom({ isFirstFight: true });

    expect(screen.getByRole('button', { name: /^Fight!/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Round by Round|Auto-Resolve|Abandon/ })).toBeNull();
  });
});
