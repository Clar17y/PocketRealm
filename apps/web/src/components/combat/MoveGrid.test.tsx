import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MoveGrid } from './MoveGrid';
import type { MoveGridProps } from './MoveGrid';

function renderGrid(props: Partial<MoveGridProps> = {}) {
  const onPlay = vi.fn();
  render(
    <MoveGrid
      unlockedActions={[]}
      next={{ actionId: 'heavy_attack', intendedActionId: 'heavy_attack' }}
      stamina={100}
      mana={100}
      potions={{}}
      onPlay={onPlay}
      {...props}
    />,
  );
  const grid = within(screen.getByRole('group', { name: 'Your own move' }));
  return { onPlay, grid };
}

describe('MoveGrid', () => {
  afterEach(cleanup);

  it('plays the template\'s move without naming it, and another one by its id', () => {
    const { onPlay, grid } = renderGrid();

    fireEvent.click(screen.getByRole('button', { name: 'Next Round: Heavy Attack' }));
    fireEvent.click(grid.getByRole('button', { name: /^Heavy Attack/ }));
    fireEvent.click(grid.getByRole('button', { name: /^Defend/ }));

    expect(onPlay.mock.calls).toEqual([[], [undefined], ['defend']]);
  });

  it('only offers moves that the player has the strength for', () => {
    const { grid } = renderGrid({ stamina: 15, mana: 0 });

    expect(grid.getByRole('button', { name: /^Light Attack/ })).toHaveProperty('disabled', false);
    expect(grid.getByRole('button', { name: /^Normal Attack/ })).toHaveProperty('disabled', true);
    expect(grid.getByRole('button', { name: /^Ward/ })).toHaveProperty('disabled', true);
  });

  it('says why the template does something else than planned', () => {
    renderGrid({ next: { actionId: 'defend', intendedActionId: 'heavy_attack' } });

    expect(screen.getByRole('button', { name: 'Next Round: Defend' })).toBeTruthy();
    expect(screen.getByText('You are too tired for your template\'s Heavy Attack.')).toBeTruthy();
  });

  it('counts the potions and hides those that the player does not have', () => {
    const { grid } = renderGrid({ potions: { hp: 3 } });

    expect(grid.getByRole('button', { name: /^Health Potion ×3/ })).toBeTruthy();
    expect(grid.queryByRole('button', { name: /^Mana Potion/ })).toBeNull();
  });

  it('adds the moves of the skill tree', () => {
    const { onPlay, grid } = renderGrid({ unlockedActions: ['power_strike'] });

    fireEvent.click(grid.getByRole('button', { name: /^Power Strike/ }));
    expect(onPlay).toHaveBeenCalledWith('power_strike');
  });
});
