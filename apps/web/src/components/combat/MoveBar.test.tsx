import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BASE_ACTION_DEFINITIONS } from '@pocketrealm/shared/constants/combatActionDefinitions';
import type { MobTelegraphEntry } from '@pocketrealm/shared';
import { MoveBar } from './MoveBar';
import type { MoveBarProps } from './MoveBar';

function renderBar(props: Partial<MoveBarProps> = {}) {
  const onPlay = vi.fn();
  const onAutoResolve = vi.fn();
  render(
    <MoveBar
      unlockedActions={[]}
      next={{ actionId: 'heavy_attack', intendedActionId: 'heavy_attack' }}
      stamina={100}
      mana={100}
      activeEffects={[]}
      potions={{}}
      onPlay={onPlay}
      onAutoResolve={onAutoResolve}
      {...props}
    />,
  );
  const bar = within(screen.getByRole('group', { name: 'Your own move' }));
  return { onPlay, onAutoResolve, bar };
}

const effect = (stat: string, modifier = 0) => ({ name: stat, stat, modifier, roundsRemaining: 2 });

/** The first moves in the bar, as many as a phone shows */
function inView() {
  const tiles = within(screen.getByRole('group', { name: 'Your own move' })).getAllByRole('button');
  return tiles.slice(0, 5).map((tile) => tile.getAttribute('aria-label')?.split(',')[0]);
}

function openPanel() {
  fireEvent.click(screen.getByRole('button', { name: /^All \d+ Moves/ }));
  return within(screen.getByRole('dialog', { name: 'All Moves' }));
}

describe('MoveBar', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('plays the template\'s move without naming it, and another one by its id', () => {
    const { onPlay, bar } = renderBar();

    fireEvent.click(screen.getByRole('button', { name: 'Next Round: Heavy Attack' }));
    fireEvent.click(bar.getByRole('button', { name: /^Heavy Attack/ }));
    fireEvent.click(bar.getByRole('button', { name: /^Defend/ }));

    expect(onPlay.mock.calls).toEqual([[], [undefined], ['defend']]);
  });

  it('leaves the rest of the fight to the template', () => {
    const { onPlay, onAutoResolve } = renderBar();

    fireEvent.click(screen.getByRole('button', { name: 'Auto-Resolve the Rest' }));

    expect(onAutoResolve).toHaveBeenCalledOnce();
    expect(onPlay).not.toHaveBeenCalled();
  });

  it('only offers moves that the player has the strength for', () => {
    const { bar } = renderBar({ stamina: 15, mana: 0 });

    expect(bar.getByRole('button', { name: /^Light Attack/ })).toHaveProperty('disabled', false);
    expect(bar.getByRole('button', { name: /^Normal Attack/ })).toHaveProperty('disabled', true);
    expect(bar.getByRole('button', { name: /^Ward/ })).toHaveProperty('disabled', true);
  });

  it('says why the template does something else than planned', () => {
    renderBar({ next: { actionId: 'defend', intendedActionId: 'heavy_attack' } });

    expect(screen.getByRole('button', { name: /^Next Round: Defend/ }).textContent).toMatch(/Too tired for Heavy Attack$/);
  });

  it('leaves nothing but the defence to a player who can\'t move', () => {
    const { bar } = renderBar({
      next: { actionId: 'defend', intendedActionId: 'heavy_attack' }, activeEffects: [effect('rooted')],
    });

    const nextRound = screen.getByRole('button', { name: /^Next Round: Defend/ });
    expect(nextRound).toHaveProperty('disabled', false);
    expect(nextRound.textContent).toMatch(/You can't move$/);
    expect(bar.getByRole('button', { name: /^Light Attack/ })).toHaveProperty('disabled', true);
  });

  it('counts the potions and hides those that the player does not have', () => {
    const { bar } = renderBar({ potions: { hp: 3 } });

    expect(bar.getByRole('button', { name: 'Health Potion, 3 left, 5 stamina' })).toBeTruthy();
    expect(bar.queryByRole('button', { name: /^Mana Potion/ })).toBeNull();
  });

  it('offers a stamina potion to the most tired player', () => {
    const { bar } = renderBar({ stamina: 0, potions: { stamina: 1 } });

    expect(bar.getByRole('button', { name: /^Stamina Potion/ })).toHaveProperty('disabled', false);
  });

  it('offers no potion that would do nothing', () => {
    const potions = { hp: 1, cleanse: 1 };
    const isOffered = (name: RegExp) => !screen.getByRole<HTMLButtonElement>('button', { name }).disabled;

    renderBar({ potions });
    expect([isOffered(/^Health Potion/), isOffered(/^Cleanse Potion/)]).toEqual([true, false]);
    cleanup();

    renderBar({ potions, activeEffects: [effect('accuracy', -5)] });
    expect([isOffered(/^Health Potion/), isOffered(/^Cleanse Potion/)]).toEqual([true, true]);
    cleanup();

    renderBar({ potions, activeEffects: [effect('accuracy', -5), effect('potionSickness')] });
    expect([isOffered(/^Health Potion/), isOffered(/^Cleanse Potion/)]).toEqual([false, false]);
  });

  it('marks the move that stops what the enemies have announced', () => {
    const attack = (damageType?: MobTelegraphEntry['damageType']): MobTelegraphEntry => ({
      mobId: 'wolf', mobName: 'Wolf', actionId: 'bite', actionLabel: 'Bite', targetMode: 'single_target', warningText: 'Wolf is preparing Bite!', damageType,
    });
    const marked = () => screen.queryAllByRole('button', { name: /stops the announced attack$/ }).map((tile) => tile.getAttribute('aria-label'));
    const counter = 'Counter, 35 stamina, stops the announced attack';
    const ward = 'Ward, 30 mana, stops the announced attack';

    renderBar({ telegraphs: [attack('physical')] });
    expect(marked()).toEqual([counter]);
    cleanup();

    renderBar({ telegraphs: [attack('magic'), attack('physical')] });
    expect(marked()).toEqual([counter, ward]);
    cleanup();

    renderBar({ telegraphs: [attack()] });
    expect(marked()).toEqual([]);
  });

  describe('with every move learned', () => {
    const everything = { unlockedActions: Object.keys(BASE_ACTION_DEFINITIONS), potions: { hp: 2 } };

    it('shows all of them in a panel, which closes with the choice', () => {
      const { onPlay, bar } = renderBar(everything);
      const count = bar.getAllByRole('button').length;
      const panel = openPanel();

      expect(screen.getByRole('button', { name: `All ${count} Moves` })).toBeTruthy();
      // One of them closes the panel.
      expect(panel.getAllByRole('button')).toHaveLength(count + 1);

      fireEvent.click(panel.getByRole('button', { name: /^Whirlwind/ }));
      expect(onPlay).toHaveBeenCalledExactlyOnceWith('whirlwind');
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('closes the panel without a move', () => {
      const { onPlay } = renderBar(everything);

      fireEvent.click(openPanel().getByRole('button', { name: 'Close' }));
      expect(screen.queryByRole('dialog')).toBeNull();

      openPanel();
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(onPlay).not.toHaveBeenCalled();
    });

    it('puts what is needed in a hurry first, then the moves that the player last picked', () => {
      renderBar(everything);
      const pick = (name: RegExp) => fireEvent.click(openPanel().getByRole('button', { name }));

      pick(/^Execute/);
      pick(/^Fire Bolt/);
      expect(inView()).toEqual(['Counter', 'Ward', 'Health Potion', 'Fire Bolt', 'Execute']);

      // Nothing jumps if the player picks one of them again.
      pick(/^Execute/);
      pick(/^Counter/);
      expect(inView()).toEqual(['Counter', 'Ward', 'Health Potion', 'Fire Bolt', 'Execute']);
      cleanup();

      renderBar({ ...everything, potions: {} });
      expect(inView()).toEqual(['Counter', 'Ward', 'Fire Bolt', 'Execute', 'Light Attack']);
    });
  });
});
