import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FLEE_CONSTANTS } from '@pocketrealm/shared';
import { mockPrisma } from '../__test__/setup';
import { calculateFleeWithGold } from './routeHelpers';

describe('calculateFleeWithGold', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Every roll is a knockout
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function loseFight() {
    return calculateFleeWithGold('p1', { evasionLevel: 1, mobLevel: 1, maxHp: 100 });
  }

  it('takes its share of the gold that is left once the player is held', async () => {
    // They spend most of it on another server while this one waits
    mockPrisma.player.findUnique.mockImplementation(async () => (
      { gold: mockPrisma.$queryRaw.mock.calls.length > 0 ? 100 : 5000 }
    ));

    const { goldLost } = await loseFight();

    expect(goldLost).toBe(100 * FLEE_CONSTANTS.GOLD_LOSS_SEVERE);
    expect(mockPrisma.$queryRaw.mock.calls.map(([, held]: unknown[]) => held)).toEqual([['p1']]);
    expect(mockPrisma.player.update).toHaveBeenCalledExactlyOnceWith({
      where: { id: 'p1' },
      data: { gold: { decrement: goldLost } },
    });
  });

  it('changes nothing for a player without gold', async () => {
    mockPrisma.player.findUnique.mockResolvedValue({ gold: 0 });

    expect(await loseFight()).toMatchObject({ outcome: 'knockout', goldLost: 0 });
    expect(mockPrisma.player.update).not.toHaveBeenCalled();
  });
});
