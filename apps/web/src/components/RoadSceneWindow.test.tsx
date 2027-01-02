import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoadSceneData, RoadSceneResult } from '@pocketrealm/shared';
import { HeroGearProvider } from './combat/HeroFigure';
import { RoadSceneWindow } from './RoadSceneWindow';

const scene: RoadSceneData = {
  key: 'bandit',
  title: 'The Injured Bandit',
  text: 'An injured bandit lies at the roadside.',
  zone: { id: 'woods', name: 'Woods' },
  options: [
    { key: 'help', label: 'Help', cost: { turns: 60 }, later: true, outcomes: [{ chance: 100 }] },
    { key: 'rob', label: 'Rob', outcomes: [{ chance: 70, gold: 200 }, { chance: 30 }] },
    { key: 'heal', label: 'Heal', needs: { skill: 'alchemy', level: 9 }, outcomes: [{ chance: 100, turns: 90 }] },
  ],
};

type Props = Parameters<typeof RoadSceneWindow>[0];

function show(more: Partial<Props> = {}) {
  const onChoose = vi.fn();
  const onClose = vi.fn();
  const windowWith = (changes: Partial<Props>) => (
    <HeroGearProvider equipment={[]}>
      <RoadSceneWindow
        scene={scene}
        end={null}
        wallet={{ gold: 0, turns: 60, skills: [{ skillType: 'alchemy', level: 3 }], guildTaxRate: 0 }}
        error={null}
        isBusy={false}
        onChoose={onChoose}
        onClose={onClose}
        {...more}
        {...changes}
      />
    </HeroGearProvider>
  );
  const { rerender } = render(windowWith({}));
  return { onChoose, onClose, change: (changes: Partial<Props>) => rerender(windowWith(changes)) };
}

afterEach(cleanup);

it('shows the price, the odds and what will be remembered before the choice', () => {
  const { onChoose, onClose } = show();
  expect(screen.getByRole('dialog', { name: 'The Injured Bandit' }).textContent).toContain('An injured bandit lies at the roadside.');

  const help = screen.getByRole('button', { name: /^Help/ });
  expect(help.textContent).toBe('HelpCosts 60 turnsSomebody will remember this');
  const rob = screen.getByRole('button', { name: /^Rob/ });
  expect(rob.textContent).toBe('Rob70%: +200 gold30%: nothing happens');
  const heal = screen.getByRole('button', { name: /^Heal/ }) as HTMLButtonElement;
  expect(heal.textContent).toBe('HealNeeds Alchemy level 9You can\'t: your level is 3+90 turns');
  expect(heal.disabled).toBe(true);

  fireEvent.click(heal);
  expect(onChoose).not.toHaveBeenCalled();
  fireEvent.click(rob);
  expect(onChoose).toHaveBeenCalledWith(scene.options[1]);
  fireEvent.click(screen.getByRole('button', { name: 'Decide later, before you leave this zone' }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('takes no second choice while the first one is on its way', () => {
  show({ isBusy: true });
  expect(screen.getAllByRole('button').every((button) => (button as HTMLButtonElement).disabled)).toBe(true);
});

it('tells how it ended and what it brought', () => {
  const result = { text: 'They had it coming.', gold: 200, turnsWon: 0, health: -5, cache: null, camp: null, effect: null } as RoadSceneResult;
  const { onClose } = show({ end: { option: scene.options[1]!, result } });
  expect(screen.queryByText(scene.text)).toBeNull();
  screen.getByText('They had it coming.');
  expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['+200 gold', '-5 health']);
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

describe('in a browser that can draw', () => {
  const shortcut: RoadSceneData = {
    ...scene,
    key: 'shortcut',
    options: [
      { key: 'take', label: 'Take the shortcut', cost: { turns: 60 }, outcomes: [{ chance: 60, turns: 330 }, { chance: 40, health: -0.4 }] },
      { key: 'road', label: 'Keep to the road', outcomes: [{ chance: 100 }] },
    ],
  };
  const text = 'You climb out of the pit with most of your skin.';
  const end = {
    option: shortcut.options[0]!,
    result: {
      text, gold: 0, turnsWon: 0, health: -40, cache: null, camp: null, effect: null,
      turns: { currentTurns: 0, timeToCapMs: 1000, lastRegenAt: '' }, tax: null, stateUpdates: {},
    } satisfies RoadSceneResult,
  };
  const isMotionReduced = vi.fn(() => false);

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: isMotionReduced() }));
    vi.stubGlobal('ImageData', class {});
    vi.stubGlobal('Image', class { decode = () => Promise.reject(new Error('There are no pictures in a test')); });
    HTMLCanvasElement.prototype.animate = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ putImageData: vi.fn() } as never);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    Reflect.deleteProperty(HTMLCanvasElement.prototype, 'animate');
  });

  function choose() {
    const shown = show({ scene: shortcut });
    act(() => { vi.advanceTimersByTime(500); });
    // The price has been paid by now.
    const paid = { end, wallet: { gold: 0, turns: 0, skills: [], guildTaxRate: 0 } };
    shown.change(paid);
    return { ...shown, reload: () => shown.change(paid) };
  }

  it('plays what comes of the choice before it tells it', () => {
    const { onChoose, onClose, reload } = choose();
    act(() => { vi.advanceTimersByTime(1000); });
    // The game loads the equipment again, as after every trip. That must not begin the scene again.
    reload();
    screen.getByText(shortcut.text);
    expect(screen.queryByText(text)).toBeNull();
    const take = screen.getByRole('button', { name: /^Take the shortcut/ });
    expect(take.textContent).not.toContain('not enough turns');
    fireEvent.click(take);
    fireEvent.click(screen.getByRole('button', { name: /^Keep to the road/ }));
    expect(onChoose).not.toHaveBeenCalled();

    act(() => { vi.advanceTimersByTime(8000); });
    screen.getByText(text);
    expect(screen.queryByText(shortcut.text)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('tells it at once to who skips that', () => {
    const { onClose } = choose();
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    screen.getByText(text);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('tells it at once to who wants less motion', () => {
    isMotionReduced.mockReturnValue(true);
    choose();
    screen.getByText(text);
    isMotionReduced.mockReturnValue(false);
  });
});
