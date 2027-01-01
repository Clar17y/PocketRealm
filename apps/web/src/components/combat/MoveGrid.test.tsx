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
      activeEffects={[]}
      potions={{}}
      onPlay={onPlay}
      {...props}
    />,
  );
  const grid = within(screen.getByRole('group', { name: 'Your own move' }));
  return { onPlay, grid };
}

const effect = (stat: string, modifier = 0) => ({ name: stat, stat, modifier, roundsRemaining: 2 });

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

  it('leaves nothing but the defence to a player who can\'t move', () => {
    const { grid } = renderGrid({
      next: { actionId: 'defend', intendedActionId: 'heavy_attack' }, activeEffects: [effect('rooted')],
    });

    expect(screen.getByRole('button', { name: 'Next Round: Defend' })).toHaveProperty('disabled', false);
    expect(screen.getByText('You can\'t move, so you can only defend.')).toBeTruthy();
    expect(grid.getByRole('button', { name: /^Light Attack/ })).toHaveProperty('disabled', true);
  });

  it('counts the potions and hides those that the player does not have', () => {
    const { grid } = renderGrid({ potions: { hp: 3 } });

    expect(grid.getByRole('button', { name: /^Health Potion ×3/ })).toBeTruthy();
    expect(grid.queryByRole('button', { name: /^Mana Potion/ })).toBeNull();
  });

  it('offers a stamina potion to the most tired player', () => {
    const { grid } = renderGrid({ stamina: 0, potions: { stamina: 1 } });

    expect(grid.getByRole('button', { name: /^Stamina Potion/ })).toHaveProperty('disabled', false);
  });

  it('offers no potion that would do nothing', () => {
    const potions = { hp: 1, cleanse: 1 };
    const isOffered = (name: RegExp) => !screen.getByRole<HTMLButtonElement>('button', { name }).disabled;

    renderGrid({ potions });
    expect([isOffered(/^Health Potion/), isOffered(/^Cleanse Potion/)]).toEqual([true, false]);
    cleanup();

    renderGrid({ potions, activeEffects: [effect('accuracy', -5)] });
    expect([isOffered(/^Health Potion/), isOffered(/^Cleanse Potion/)]).toEqual([true, true]);
    cleanup();

    renderGrid({ potions, activeEffects: [effect('accuracy', -5), effect('potionSickness')] });
    expect([isOffered(/^Health Potion/), isOffered(/^Cleanse Potion/)]).toEqual([false, false]);
  });

  it('adds the moves of the skill tree', () => {
    const { onPlay, grid } = renderGrid({ unlockedActions: ['power_strike'] });

    fireEvent.click(grid.getByRole('button', { name: /^Power Strike/ }));
    expect(onPlay).toHaveBeenCalledWith('power_strike');
  });
});
