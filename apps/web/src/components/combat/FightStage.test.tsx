import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FightStage } from './FightStage';
import type { StageFoe } from './FightStage';
import { STAGE_FOE, STAGE_HERO } from './fightStageUtils';
import type { StageBeat, StageMove, StagePop } from './fightStageUtils';
import { HeroGearProvider } from './HeroFigure';

const hero = { name: 'Ragnar', hp: 90, maxHp: 100 };
const wolf: StageFoe = { id: 'wolf', name: 'Young Wolf', hp: 30, maxHp: 40, imageSrc: '/wolf.webp' };
const boar: StageFoe = { id: 'boar', name: 'Wild Boar', hp: 50, maxHp: 50, imageSrc: '/boar.webp' };

function move(by: string, actionId: string, targetId: string, pops: Partial<StagePop>[] = []): StageMove {
  return {
    by,
    actionId,
    label: actionId,
    targets: [{ id: targetId, outcome: 'hit' }],
    pops: pops.map((pop) => ({ target: targetId, text: `${pop.hp ?? -1}`, tone: 'damage', hp: -1, ...pop })),
    isAnswer: by !== STAGE_HERO,
  };
}

function beat(...moves: StageMove[]): StageBeat {
  return { key: 1, moves, guarding: [] };
}

/** The pictures of the moves that just begin, over the heads of those who make them. */
function signs(container: HTMLElement): (string | null)[] {
  return [...container.querySelectorAll('.stage-sign img')].map((image) => image.getAttribute('src'));
}

/** The pictures of all dressed figures, each from front to back. */
function outfits(container: HTMLElement): string[][] {
  return [...container.querySelectorAll<HTMLElement>('[style*="/assets/hero/"]')]
    .map(({ style }) => [...style.backgroundImage.matchAll(/hero_(\w+)\.webp/g)].map(([, name]) => name));
}

describe('FightStage', () => {
  afterEach(cleanup);

  it('dresses the hero in what the player wears, over linen clothes', () => {
    const equipment = [
      { slot: 'main_hand', item: { template: { name: 'Iron Longsword' } } },
      { slot: 'head', item: { template: { name: 'Dark Iron Helm' } } },
      { slot: 'chest', item: null },
    ];
    const { container } = render(
      <HeroGearProvider equipment={equipment}><FightStage hero={hero} foes={[wolf]} beats={[]} /></HeroGearProvider>,
    );

    expect(outfits(container)).toEqual([
      ['dark_iron_helm', 'linen_gloves', 'linen_chest', 'linen_boots', 'linen_legs', 'body', 'iron_longsword'],
    ]);
  });

  it('draws another player in their own equipment', () => {
    const rival: StageFoe = { id: STAGE_FOE, name: 'Valkyr', hp: 10, maxHp: 10, gear: { off_hand: 'Ironbark Shield' } };
    const { container } = render(<FightStage hero={hero} foes={[rival]} beats={[]} />);

    const [mine, theirs] = outfits(container);
    expect(mine).not.toContain('ironbark_shield');
    expect(theirs[0]).toBe('ironbark_shield');
  });

  it('has a place opposite the hero for what the player has won', () => {
    render(<FightStage hero={hero} foes={[]} prize={<p>A chest</p>} beats={[]} />);

    const stage = screen.getByRole('region', { name: 'Fight' });
    expect(stage.contains(screen.getByText('A chest'))).toBe(true);
  });

  it('lets the player choose a target and take it back, but not a fallen monster', () => {
    const onSetTarget = vi.fn();
    const foes = [wolf, boar, { ...wolf, id: 'dead', name: 'Old Wolf', hp: 0 }];
    render(<FightStage hero={hero} foes={foes} beats={[]} targetId="boar" onSetTarget={onSetTarget} />);

    fireEvent.click(screen.getByRole('button', { name: 'Target Young Wolf' }));
    const chosen = screen.getByRole('button', { name: 'Target Wild Boar' });
    fireEvent.click(chosen);

    expect(chosen.getAttribute('aria-pressed')).toBe('true');
    expect(onSetTarget.mock.calls).toEqual([['wolf'], [null]]);
    expect(screen.queryByRole('button', { name: 'Target Old Wolf' })).toBeNull();
  });

  it('puts numbers side by side and every word below them in a row of its own', () => {
    render(<FightStage hero={hero} foes={[wolf]} beats={[beat(move('wolf', 'trash_attack', STAGE_HERO, [
      { text: 'Ward', tone: 'note' }, { text: '-5' }, { text: '-7' }, { text: 'Blocked', tone: 'note' },
    ]))]} />);

    const place = (text: string) => {
      const { left, top } = screen.getByText(text).style;
      return [left, top].map((value) => Number(/([-+]) ?(\d+)px/.exec(value)?.slice(1).join('') ?? 0));
    };
    const [[x5, y5], [x7, y7], [, yWard], [, yBlocked]] = ['-5', '-7', 'Ward', 'Blocked'].map(place);
    expect(Math.abs(x5 - x7)).toBeGreaterThan(40);
    expect(yWard).toBeGreaterThan(Math.max(y5, y7));
    expect(yBlocked).toBeGreaterThan(yWard);
  });

  it('says above a monster which attack is coming and what it will do', () => {
    const warning = { actionLabel: 'Magic Burst', damageType: 'magic' as const, expectedDamage: 14 };
    const { container } = render(<FightStage hero={hero} foes={[wolf, { ...boar, warning }]} beats={[]} />);

    const preparing = container.querySelectorAll('.stage-preparing');
    expect(preparing).toHaveLength(1);
    expect(preparing[0].querySelector('img')?.getAttribute('src')).toBe('/boar.webp');
    const sign = screen.getByText('Magic Burst');
    expect(sign.textContent).toBe('Magic Burst14');
    expect(sign.contains(screen.getByLabelText('magic'))).toBe(true);
  });

  it('changes the warning once the last monster has struck, and takes that of a monster away when it falls', () => {
    vi.useFakeTimers();
    const old = { actionLabel: 'Heavy Blow', damageType: 'physical' as const, expectedDamage: 14 };
    const next = { ...old, actionLabel: 'Maul' };
    const round = beat(move(STAGE_HERO, 'light_attack', 'boar', [{ hp: -50 }]), move('wolf', 'trash_heavy_blow', STAGE_HERO));
    const { rerender } = render(<FightStage hero={hero} foes={[{ ...wolf, warning: old }, { ...boar, warning: old }]} beats={[]} />);

    rerender(<FightStage hero={hero} foes={[{ ...wolf, warning: next }, { ...boar, hp: 0 }]} beats={[round]} />);
    expect(screen.getAllByText('Heavy Blow')).toHaveLength(2);

    act(() => { vi.advanceTimersByTime(400); });
    expect(screen.getAllByText('Heavy Blow')).toHaveLength(1);
    expect(screen.queryByText('Maul')).toBeNull();

    act(() => { vi.advanceTimersByTime(400); });
    expect(screen.queryByText('Heavy Blow')).toBeNull();
    expect(screen.getByText('Maul')).toBeTruthy();
    vi.useRealTimers();
  });

  it('shows the picture of a move over the head of a player who makes it, and none for a monster', () => {
    const round = beat(move(STAGE_HERO, 'power_strike', 'wolf'), move('wolf', 'trash_attack', STAGE_HERO));
    const { container } = render(<FightStage hero={hero} foes={[wolf]} beats={[round]} />);
    expect(signs(container)).toEqual(['/assets/moves/move_power_strike-pixelated-128.webp']);
    cleanup();

    const rival: StageFoe = { id: STAGE_FOE, name: 'Valkyr', hp: 10, maxHp: 10, gear: { main_hand: 'Maple Longbow' } };
    for (const [actionId, picture] of [['fire_bolt', 'fire_bolt'], ['light_attack', 'light_attack_bow']]) {
      const duel = render(<FightStage hero={hero} foes={[rival]} beats={[beat(move(STAGE_FOE, actionId, STAGE_HERO))]} />);
      expect(signs(duel.container)).toEqual([`/assets/moves/move_${picture}-pixelated-128.webp`]);
      cleanup();
    }
  });

  it('takes health away blow by blow and shows a new effect only when the attack lands', () => {
    vi.useFakeTimers();
    const round = beat(
      move(STAGE_HERO, 'light_attack', 'wolf', [{ hp: -18 }]),
      move('wolf', 'trash_attack', STAGE_HERO, [{ hp: -5 }]),
      move('boar', 'trash_attack', STAGE_HERO, [{ hp: -15 }]),
    );
    const { rerender } = render(<FightStage hero={hero} foes={[wolf, boar]} beats={[]} />);

    const effects = [{ name: 'Frozen', stat: 'evasion', modifier: -10, roundsRemaining: 1 }];
    rerender(<FightStage hero={{ ...hero, hp: 70 }} foes={[{ ...wolf, hp: 12, effects }, boar]} beats={[round]} />);
    expect(screen.getByText('HP 30/40')).toBeTruthy();
    expect(screen.queryByText('Frozen')).toBeNull();

    act(() => { vi.advanceTimersByTime(500); });
    expect(screen.getByText('HP 12/40')).toBeTruthy();
    expect(screen.getByText('Frozen')).toBeTruthy();
    expect(screen.getByText('HP 90/100')).toBeTruthy();

    act(() => { vi.advanceTimersByTime(250); });
    expect(screen.getByText('HP 85/100')).toBeTruthy();
    act(() => { vi.advanceTimersByTime(450); });
    expect(screen.getByText('HP 70/100')).toBeTruthy();
    vi.useRealTimers();
  });

  it('goes on from the end of a round that the next one cuts short', () => {
    vi.useFakeTimers();
    const attack = (key: number) => ({ ...beat(move(STAGE_HERO, 'light_attack', 'wolf', [{ hp: -10 }])), key });
    const { rerender } = render(<FightStage hero={hero} foes={[wolf, boar]} beats={[]} />);

    rerender(<FightStage hero={hero} foes={[{ ...wolf, hp: 20 }, boar]} beats={[attack(1)]} />);
    rerender(<FightStage hero={hero} foes={[{ ...wolf, hp: 10 }, boar]} beats={[attack(1), attack(2)]} />);
    expect(screen.getByText('HP 20/40')).toBeTruthy();

    act(() => { vi.advanceTimersByTime(500); });
    expect(screen.getByText('HP 10/40')).toBeTruthy();
    vi.useRealTimers();
  });

  it('does not let the numbers of old rounds rise again for somebody who comes back to a fight', () => {
    const attack = (key: number) => ({ ...beat(move(STAGE_HERO, 'light_attack', 'wolf', [{ hp: -key }])), key });
    const stage = (...keys: number[]) => <FightStage hero={hero} foes={[wolf, boar]} beats={keys.map(attack)} />;
    const { container, rerender } = render(stage());
    const numbersAfter = (...keys: number[]) => {
      rerender(stage(...keys));
      return [...container.querySelectorAll('.stage-pop')].map(({ textContent }) => textContent);
    };

    expect(numbersAfter(6, 7)).toEqual(['-7']);
    // The last round may still be on its way when the next one comes.
    expect(numbersAfter(7, 8)).toEqual(['-7', '-8']);
    // Another room
    expect(numbersAfter(1)).toEqual(['-1']);
    expect(numbersAfter(1, 2)).toEqual(['-1', '-2']);
  });

  it('lets the hero lie where they fell, and a monster vanish', () => {
    const { container } = render(<FightStage hero={{ ...hero, hp: 0 }} foes={[{ ...wolf, hp: 0 }, boar]} beats={[]} />);
    const isLying = (id: string) => container.querySelector(`[data-figure="${id}"] .stage-lying`) !== null;

    expect([STAGE_HERO, 'wolf'].map(isLying)).toEqual([true, false]);
    expect(container.querySelectorAll('[data-figure] > .opacity-0')).toHaveLength(1);
  });
});
