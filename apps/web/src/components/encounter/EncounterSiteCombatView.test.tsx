import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeEncounterMobId } from '@pocketrealm/shared';
import type { ExpeditionRoundLog, MobTelegraphEntry } from '@pocketrealm/shared';
import type { EncounterAutoResolveResponse, EncounterRoundSnapshot, EncounterStartRoomResponse } from '@/lib/api/combat';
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
      hasDecayedMobs={false}
      onAutoResolve={vi.fn(async () => result)}
      onStartRoom={vi.fn()}
      onResolveRound={vi.fn()}
      onAbandon={vi.fn()}
      onAdvanceRoom={vi.fn()}
      onComplete={vi.fn()}
      onActivateTemplate={vi.fn()}
      setError={vi.fn()}
      {...props}
    />,
  );
  const monsters = () => [...container.querySelectorAll('section[aria-label="Fight"] img')].map((image) => image.getAttribute('src'));
  const caption = () => container.querySelector('[aria-live="polite"]')?.textContent;
  const warnings = () => container.querySelectorAll('.stage-preparing').length;
  return { monsters, caption, warnings };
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
    const { caption, warnings } = renderRoom();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Auto-Resolve/ })); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1100); });

    expect(caption()).toBe('Round 1 / 2Power StrikeBandit Scout is preparing Cleave!');
    expect(warnings()).toBe(1);

    await act(async () => { await vi.advanceTimersByTimeAsync(1100); });
    expect(caption()).toBe('Round 2 / 2Power Strike');
    expect(warnings()).toBe(0);

    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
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

  it('warns in a fight by hand from the start', async () => {
    const started: EncounterStartRoomResponse = {
      currentRoom: 1,
      totalRooms: 2,
      mobs: result.initialMobs.map((mob) => ({ ...mob, mobTemplateId: mob.name })),
      playerState,
      roundNumber: 0,
      telegraphs: [bite],
    };
    const { caption, warnings } = renderRoom({ onStartRoom: async () => started });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Fight Manually/ })); });
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });

    expect(caption()).toBe('Tap a monster to target it.Tough Young Wolf is preparing Bite!');
    expect(warnings()).toBe(1);
  });
});
