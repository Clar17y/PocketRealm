import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LastCombatLogEntry } from '@/app/game/gameController.types';
import { CombatPlayback } from './CombatPlayback';

const log: LastCombatLogEntry[] = [
  { round: 1, actor: 'combatantA', action: 'attack', actionName: 'Power Strike', message: '', roll: 80, damage: 12, combatantAHpAfter: 40, combatantBHpAfter: 28 },
  { round: 1, actor: 'combatantB', action: 'attack', actionName: 'Bite', message: '', roll: 90, damage: 40, combatantAHpAfter: 0, combatantBHpAfter: 28 },
];

const scrollIntoView = vi.fn();

function play(props: Partial<React.ComponentProps<typeof CombatPlayback>> = {}) {
  const onComplete = vi.fn();
  const { container } = render(
    <CombatPlayback
      mobDisplayName="Young Wolf"
      outcome="defeat"
      playerStartHp={40}
      playerMaxHp={50}
      mobMaxHp={40}
      log={log}
      onComplete={onComplete}
      onSkip={vi.fn()}
      {...props}
    />,
  );
  return { container, onComplete };
}

/** The caption under the stage. */
function caption(container: HTMLElement): string | null | undefined {
  return container.querySelector('[aria-live="polite"]')?.textContent;
}

function wait(ms: number): void {
  act(() => { vi.advanceTimersByTime(ms); });
}

describe('CombatPlayback', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Element.prototype.scrollIntoView = scrollIntoView;
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('tells one move after the other and ends with the outcome once the last one has landed', () => {
    const { container, onComplete } = play({ defeatButtonLabel: 'Back' });
    expect(caption(container)).toBe('');

    wait(1000);
    expect(caption(container)).toContain('Power Strike: 12');

    wait(1000);
    expect(caption(container)).toContain('Bite: 40');
    wait(700);
    expect(caption(container)).toBe('Defeated!');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onComplete).toHaveBeenCalledOnce();
  });

  it('goes on by itself after a victory', () => {
    const { container, onComplete } = play({ outcome: 'victory' });

    wait(1000);
    wait(1000);
    wait(700);
    expect(caption(container)).toBe('Victory!');
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
    wait(1500);
    expect(onComplete).toHaveBeenCalledOnce();
  });

  it('scrolls to the stage first and to the button once the player has to press it', () => {
    play({ outcome: 'draw' });
    const scrolledTo = scrollIntoView.mock.contexts as HTMLElement[];
    expect(scrolledTo.map((element) => element.querySelector('section') !== null)).toEqual([true]);

    wait(1000);
    wait(1000);
    wait(700);
    const shown = scrollIntoView.mock.contexts.at(-1) as HTMLElement;
    expect(shown.contains(screen.getByRole('button', { name: 'Continue' }))).toBe(true);
  });

  it('shows the picture of a player\'s move next to its name', () => {
    const [strike, bite] = log;
    const { container } = play({ log: [{ ...strike, actionId: 'power_strike' }, { ...bite, actionId: 'trash_attack' }] });
    const picture = () => container.querySelector('[aria-live="polite"] img')?.getAttribute('src');

    wait(1000);
    expect(picture()).toBe('/assets/moves/move_power_strike-pixelated-128.webp');
    wait(1000);
    expect(picture()).toBeUndefined();
  });

  it('warns of an announced attack until it has been made', () => {
    const announced: LastCombatLogEntry = {
      round: 1, actor: 'combatantB', action: 'announce', actionName: 'Heavy Blow', message: 'Young Wolf is preparing Heavy Blow!',
      announcement: { damageType: 'physical', expectedDamage: 38 }, combatantAHpAfter: 40, combatantBHpAfter: 40,
    };
    const { container } = play({ log: [announced, ...log] });

    wait(1000);
    expect(caption(container)).toBe('Young Wolf is preparing Heavy Blow!');
    expect(container.querySelector('.stage-preparing')).not.toBeNull();
    expect(container.textContent).toContain('is coming, about 38 physical dmg');

    wait(1000);
    expect(container.querySelector('.stage-preparing')).not.toBeNull();

    wait(1000);
    expect(container.querySelector('.stage-preparing')).toBeNull();
  });

  it('fights in the arena unless it is told where', () => {
    const picture = (container: HTMLElement) =>
      /url\("?([^")]+)"?\)/.exec(container.querySelector<HTMLElement>('.bg-cover')?.style.backgroundImage ?? '')?.[1];

    expect(picture(play().container)).toBe('/assets/screens/screen_arena_fight.webp');
    cleanup();
    expect(picture(play({ backgroundSrc: '/forest.webp' }).container)).toBe('/forest.webp');
  });
});
