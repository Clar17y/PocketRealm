import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { RoadSceneData, RoadSceneResult } from '@pocketrealm/shared';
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

function show(more: Partial<Parameters<typeof RoadSceneWindow>[0]> = {}) {
  const onChoose = vi.fn();
  const onClose = vi.fn();
  render(
    <RoadSceneWindow
      scene={scene}
      end={null}
      wallet={{ gold: 0, turns: 60, skills: [{ skillType: 'alchemy', level: 3 }], guildTaxRate: 0 }}
      error={null}
      isBusy={false}
      onChoose={onChoose}
      onClose={onClose}
      {...more}
    />,
  );
  return { onChoose, onClose };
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
