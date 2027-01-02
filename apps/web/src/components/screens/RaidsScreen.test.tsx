import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ORIGINAL_GAME_NUMBERS,
  type CompanionData,
  type CompanionRaidData,
  type CompanionRaidOverview,
  type ExpeditionRoundLog,
} from '@pocketrealm/shared';
import { RaidsScreen } from './RaidsScreen';

const api = vi.hoisted(() => ({
  getCompanionRaids: vi.fn(),
  startCompanionRaid: vi.fn(),
  fightCompanionRaid: vi.fn(),
  abandonCompanionRaid: vi.fn(),
}));

vi.mock('@/lib/api/raids', () => api);
vi.mock('@/lib/api/templates', () => ({
  getTemplates: async () => ({ data: { templates: [] } }),
  activateTemplate: vi.fn(),
}));
vi.mock('@/hooks/useGameNumbers', () => ({
  useGameNumbers: () => ({ ...ORIGINAL_GAME_NUMBERS, 'EXPEDITION_CONSTANTS.LEVEL_REQUIREMENT_BY_TIER.1': 15 }),
}));

function companion(id: string, name: string, role: CompanionData['role']): CompanionData {
  return {
    id, name, role, description: 'Somebody.', price: 2500,
    hp: 200, accuracy: 30, defence: 50, magicDefence: 40, dodge: 5, damageMin: 10, damageMax: 20, damageType: 'physical',
    critChance: 0.05, critDamage: 0, stamina: 100, staminaRegen: 10, mana: 50, manaRegen: 5, actions: ['taunt'],
  };
}

const OVERVIEW: CompanionRaidOverview = {
  companions: [companion('torvin', 'Torvin Oakhelm', 'tank'), companion('ysolde', 'Ysolde Fairweather', 'healer')],
  themes: [
    { id: 'spider_nest', opensAt: '2100-01-08T16:00:00.000Z', timesCompleted: 1 },
    { id: 'wolf_pack', opensAt: null, timesCompleted: 2 },
  ],
  raid: null,
};

function member(playerId: string, username: string): CompanionRaidData['party'][number] {
  return {
    playerId, username, currentHp: 100, currentStamina: 50, currentMana: 20, maxHp: 200, maxStamina: 100, maxMana: 50,
    isKnockedOut: false, totalDamage: 0, totalHealing: 0, roomDamage: 0, roomHealing: 0, activeEffects: [], threatValue: 0,
  };
}

const RAID: CompanionRaidData = {
  id: 'raid-1',
  themeId: 'wolf_pack',
  status: 'in_progress',
  attempt: 1,
  currentRoom: 0,
  roomTypes: ['trash', 'final_boss'],
  roundNumber: 3,
  mobs: [
    { id: 'mob-0-0', name: 'Timber Wolf', prefix: null, hp: 80, maxHp: 136, activeEffects: [] },
    { id: 'mob-0-1', name: 'Snarler', prefix: null, hp: 111, maxHp: 111, activeEffects: [] },
  ],
  party: [member('player-1', 'Vex'), member('torvin', 'Torvin Oakhelm')],
  roundLogs: [],
  tokensEarned: 0,
};

function roundLog(round: number): ExpeditionRoundLog {
  return {
    round,
    roomIndex: 0,
    phases: {
      playerAttacks: [], defences: [], mobActions: [], healing: [], effectTicks: [],
      outcome: { mobsAlive: 2, mobsKilled: 0, playersAlive: 2, playersKnockedOut: 0, roomCleared: false, wipe: false },
    },
    telegraphs: [],
  };
}

type Props = ComponentProps<typeof RaidsScreen>;

async function open(overview: CompanionRaidOverview = OVERVIEW, overrides: Partial<Props> = {}) {
  api.getCompanionRaids.mockResolvedValue({ data: overview });
  const props: Props = {
    playerId: 'player-1',
    characterLevel: 15,
    gold: 5000,
    turns: 300,
    isRecovering: false,
    onTurnsChange: vi.fn(),
    onStateUpdates: vi.fn(),
    onItemPurchased: vi.fn(),
    onSceneChange: vi.fn(),
    ...overrides,
  };
  const view = render(<RaidsScreen {...props} />);
  await screen.findByRole('region', { name: overview.raid ? 'Fight' : 'Companions' });
  return { props, view };
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  localStorage.setItem('howto_raids', '1');
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('RaidsScreen', () => {
  it('says so when the backend has no raids for one player yet', async () => {
    api.getCompanionRaids.mockResolvedValue({ error: { message: 'x', code: 'UNKNOWN_ROUTE' } });
    render(<RaidsScreen {...({ onSceneChange: vi.fn() } as unknown as Props)} />);

    expect(await screen.findByText('No raids here yet')).toBeTruthy();
  });

  it('hires companions for the first open raid and starts it', async () => {
    const { props } = await open();
    expect(screen.getByRole('button', { name: /Spider Nest/ })).toHaveProperty('disabled', true);
    api.startCompanionRaid.mockResolvedValue({
      data: { raid: RAID, turns: { currentTurns: 7 }, stateUpdates: { gold: 0 } },
    });

    click('Hire Torvin Oakhelm');
    click('Hire Ysolde Fairweather');
    expect(screen.getByText('5,000 gold, 300 turns')).toBeTruthy();
    click('Start');

    await screen.findByRole('region', { name: 'Fight' });
    expect(api.startCompanionRaid).toHaveBeenCalledWith('wolf_pack', ['torvin', 'ysolde']);
    expect(props.onTurnsChange).toHaveBeenCalledWith(7);
    expect(props.onStateUpdates).toHaveBeenCalledWith({ gold: 0 });
  });

  it.each<[string, Partial<Props>]>([
    ['Level 15 required', { characterLevel: 14 }],
    ['Recover first', { isRecovering: true }],
    ['Not enough gold', { gold: 2499 }],
    ['Not enough turns', { turns: 299 }],
  ])('does not start with the obstacle "%s"', async (obstacle, overrides) => {
    await open(OVERVIEW, overrides);
    click('Hire Torvin Oakhelm');

    expect(screen.getByRole('button', { name: obstacle })).toHaveProperty('disabled', true);
  });

  it('sends the orders with the position that the player sees', async () => {
    await open({ ...OVERVIEW, raid: RAID });
    api.fightCompanionRaid.mockResolvedValue({
      data: { raid: { ...RAID, roundNumber: 4, mobs: [RAID.mobs[1]] }, outcome: 'undecided', tokensAwarded: 0, stateUpdates: {} },
    });

    click('Attack Timber Wolf');
    click('Heal Torvin');
    click('Fight one round');
    await screen.findByText('Round 4');
    expect(api.fightCompanionRaid).toHaveBeenLastCalledWith({
      id: 'raid-1', attempt: 1, currentRoom: 0, roundNumber: 3, mode: 'round', targetMobId: 'mob-0-0', healTargetId: 'torvin',
    });

    // The wolf is gone, so nobody can attack it any more.
    click('Fight the room');
    expect(api.fightCompanionRaid).toHaveBeenLastCalledWith({
      id: 'raid-1', attempt: 1, currentRoom: 0, roundNumber: 4, mode: 'room', healTargetId: 'torvin',
    });
  });

  it('tells what a room brought and shows the lair of the boss next', async () => {
    const { props, view } = await open({ ...OVERVIEW, raid: RAID });
    expect(props.onSceneChange).toHaveBeenLastCalledWith({ theme: 'wolf_pack', isBossRoom: false });
    api.fightCompanionRaid.mockResolvedValue({
      data: { raid: { ...RAID, currentRoom: 1, roundNumber: 0, tokensEarned: 1 }, outcome: 'cleared', tokensAwarded: 1, stateUpdates: {} },
    });

    click('Fight the room');
    expect(await screen.findByText(/^Room 1 cleared for 1 token\./)).toBeTruthy();
    expect(props.onSceneChange).toHaveBeenLastCalledWith({ theme: 'wolf_pack', isBossRoom: true });

    view.unmount();
    expect(props.onSceneChange).toHaveBeenLastCalledWith(null);
  });

  it('plays the rounds of a room before it tells what the room brought', async () => {
    const { props } = await open({ ...OVERVIEW, raid: RAID });
    api.fightCompanionRaid.mockResolvedValue({
      data: {
        raid: { ...RAID, currentRoom: 1, roundNumber: 0, tokensEarned: 1, roundLogs: [roundLog(4), roundLog(5)] },
        outcome: 'cleared',
        tokensAwarded: 1,
        stateUpdates: {},
      },
    });

    click('Fight the room');
    expect(await screen.findByText('Round 4 of 5')).toBeTruthy();
    expect(screen.getByText('Room 1 / 2')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^(Fight|Attack|Heal)/ })).toBeNull();
    expect(props.onSceneChange).toHaveBeenLastCalledWith({ theme: 'wolf_pack', isBossRoom: false });

    click('Skip');
    expect(screen.getByText(/^Room 1 cleared for 1 token\./)).toBeTruthy();
    expect(screen.getByText('Room 2 / 2')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Fight the room/ })).toBeTruthy();
  });

  it('plays only what happens since the player has come back to a raid', async () => {
    const withBite = (round: number): ExpeditionRoundLog => {
      const log = roundLog(round);
      const target = { playerId: 'player-1', username: 'Vex', damageTaken: round, blocked: false, dodged: false, knockedOut: false };
      log.phases.mobActions = [{
        mobId: 'mob-0-1', mobName: 'Snarler', actionId: 'bite', actionLabel: 'Bite', targetMode: 'single_target', wasTelegraphed: false,
        targets: [target],
      }];
      return log;
    };
    const { view } = await open({ ...OVERVIEW, raid: { ...RAID, roundLogs: [withBite(3)] } });
    const numbers = () => [...view.container.querySelectorAll('.stage-pop')].map(({ textContent }) => textContent);
    expect(numbers()).toEqual([]);

    api.fightCompanionRaid.mockResolvedValue({
      data: {
        raid: { ...RAID, roundNumber: 4, roundLogs: [withBite(3), withBite(4)] }, outcome: 'undecided', tokensAwarded: 0, stateUpdates: {},
      },
    });
    click('Fight one round');
    await waitFor(() => expect(numbers()).toEqual(['-4']));
  });

  it('asks the server where the raid stands after an error', async () => {
    await open({ ...OVERVIEW, raid: RAID });
    api.fightCompanionRaid.mockResolvedValue({
      error: { message: 'The raid has moved on in the meantime', code: 'CONCURRENT_MODIFICATION' },
    });
    api.getCompanionRaids.mockResolvedValue({ data: { ...OVERVIEW, raid: { ...RAID, roundNumber: 9 } } });

    click('Fight one round');

    expect(await screen.findByText('Round 9')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe('The raid has moved on in the meantime');
  });

  it('shows the result of the last fight until the player goes back to the raids', async () => {
    await open({ ...OVERVIEW, raid: RAID });
    api.fightCompanionRaid.mockResolvedValue({
      data: { raid: { ...RAID, status: 'completed', mobs: [], tokensEarned: 26 }, outcome: 'cleared', tokensAwarded: 17, stateUpdates: {} },
    });
    api.getCompanionRaids.mockResolvedValue({ data: OVERVIEW });

    click('Fight the room');
    expect(await screen.findByText('Victory! The raid brought you 26 tokens.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Fight/ })).toBeNull();

    click('Back to the raids');
    expect(await screen.findByRole('region', { name: 'Companions' })).toBeTruthy();
  });

  it('abandons a raid only after a question', async () => {
    await open({ ...OVERVIEW, raid: RAID });
    api.abandonCompanionRaid.mockResolvedValue({ data: { success: true } });
    api.getCompanionRaids.mockResolvedValue({ data: OVERVIEW });

    click('Abandon this raid');
    expect(api.abandonCompanionRaid).not.toHaveBeenCalled();
    click('Abandon');

    expect(await screen.findByRole('region', { name: 'Companions' })).toBeTruthy();
    expect(api.abandonCompanionRaid).toHaveBeenCalledExactlyOnceWith('raid-1');
  });
});
