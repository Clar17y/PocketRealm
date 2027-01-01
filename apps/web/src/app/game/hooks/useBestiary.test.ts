import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Screen } from '../gameController.types';
import { useBestiary } from './useBestiary';

const { getBestiary } = vi.hoisted(() => ({ getBestiary: vi.fn() }));

vi.mock('@/lib/api', () => ({ getBestiary, getExpeditionBestiary: vi.fn(), getWorldBossBestiary: vi.fn() }));

describe('useBestiary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getBestiary.mockResolvedValue({ data: { mobs: [{ id: 'wolf' }], prefixSummary: [] } });
  });

  it('loads the monsters for the training grounds, which let the player choose one', async () => {
    const { result, rerender } = renderHook(
      ({ screen }: { screen: Screen }) => useBestiary(true, screen),
      { initialProps: { screen: 'home' as Screen } },
    );
    expect(getBestiary).not.toHaveBeenCalled();

    rerender({ screen: 'training' });
    await waitFor(() => expect(result.current.bestiaryMobs).toHaveLength(1));
  });
});
