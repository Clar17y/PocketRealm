import React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getCombatLog, getCombatLogs } from '@/lib/api';
import type { CombatHistoryListItemResponse, CombatResultResponse } from '@/lib/api';
import { CombatHistory } from './CombatHistory';

vi.mock('@/lib/api', () => ({ getCombatLog: vi.fn(), getCombatLogs: vi.fn(), getEncounterSiteFights: vi.fn() }));

const floor = {
  logId: 'log', createdAt: '2027-01-01T12:00:00.000Z', outcome: 'cleared', source: 'dungeon_floor', roundCount: 1, xpGained: 63,
  fightCount: 1, mobFamilyName: 'Witches', siteName: 'Endless Dungeon', zoneName: 'Endless Dungeon', siteRoom: 7, siteTotalRooms: null,
  siteMode: 'auto', mobName: null, mobDisplayName: null,
} as CombatHistoryListItemResponse;

const fight = {
  rounds: [{
    roundNumber: 1,
    log: {
      round: 1,
      roomIndex: 0,
      phases: {
        playerAttacks: [],
        defences: [],
        mobActions: [],
        healing: [],
        effectTicks: [],
        outcome: { mobsAlive: 0, mobsKilled: 3, playersAlive: 1, playersKnockedOut: 0, roomCleared: true, wipe: false },
      },
      telegraphs: [],
    },
  }],
  rewards: { xp: 63, loot: [{ itemTemplateId: 'heart', itemName: 'Bog Heart', quantity: 1 }] },
} as unknown as CombatResultResponse;

describe('CombatHistory', () => {
  afterEach(cleanup);

  it('shows a floor of the Endless Dungeon with its rounds and its loot', async () => {
    vi.mocked(getCombatLogs).mockResolvedValue({
      data: {
        logs: [floor],
        pagination: { page: 1, pageSize: 8, total: 1, totalPages: 1, hasNext: false, hasPrevious: false },
        filters: { zones: [], mobs: [] },
      },
    });
    vi.mocked(getCombatLog).mockResolvedValue({ data: { logId: 'log', createdAt: floor.createdAt, combat: fight } });
    await act(async () => { render(<CombatHistory />); });

    expect(screen.getByText('Floor 7')).toBeTruthy();
    expect(screen.getByText('Endless Dungeon — Floor 7')).toBeTruthy();
    expect(screen.getByText('Round 1')).toBeTruthy();
    expect(screen.getByText('Bog Heart x1')).toBeTruthy();
  });
});
