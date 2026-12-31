import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ORIGINAL_GAME_NUMBERS } from '@pocketrealm/shared';
import { useGameNumbers } from '@/hooks/useGameNumbers';
import { Gathering } from './Gathering';

vi.mock('@/hooks/useGameNumbers', () => ({ useGameNumbers: vi.fn() }));

vi.mock('@/components/ui/Slider', () => ({
  Slider: ({ min, max, step }: { min: number; max: number; step: number }) => <div>{`slider ${min}-${max} by ${step}`}</div>,
}));

const NODE = {
  id: 'node-1',
  name: 'Copper Ore',
  levelRequired: 1,
  baseYield: 2,
  zoneId: 'zone-1',
  zoneName: 'Old Mine',
  remainingCapacity: 10,
  maxCapacity: 10,
  sizeName: 'Large',
};

function screenWithCost(baseTurnCost: number) {
  vi.mocked(useGameNumbers).mockReturnValue({ ...ORIGINAL_GAME_NUMBERS, 'GATHERING_CONSTANTS.BASE_TURN_COST': baseTurnCost });
  return (
    <Gathering
      skillName="Mining"
      skillLevel={1}
      xpRate={100}
      nodes={[NODE]}
      currentZoneId="zone-1"
      availableTurns={1000}
      activityLog={[]}
      nodesLoading={false}
      nodesError={null}
      page={1}
      pagination={{ page: 1, pageSize: 10, total: 1, totalPages: 1, hasNext: false, hasPrevious: false }}
      filters={{ zones: [], resourceTypes: [] }}
      zoneFilter="all"
      resourceTypeFilter="all"
      onPageChange={vi.fn()}
      onZoneFilterChange={vi.fn()}
      onResourceTypeFilterChange={vi.fn()}
      onStartGathering={vi.fn()}
    />
  );
}

describe('Gathering', () => {
  afterEach(cleanup);

  it('plans the turns with the cost that the server uses now', () => {
    const { rerender } = render(screenWithCost(30));
    expect(screen.getByText('slider 30-150 by 30')).toBeTruthy();
    expect(screen.getByText('5 actions x 2 base')).toBeTruthy();

    // The server's answer arrives after the page has opened
    rerender(screenWithCost(40));
    expect(screen.getByText('slider 40-200 by 40')).toBeTruthy();
    expect(screen.getByText('5 actions x 2 base')).toBeTruthy();
  });
});
