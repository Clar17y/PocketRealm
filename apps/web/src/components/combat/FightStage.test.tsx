import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FightStage } from './FightStage';
import type { StageFoe } from './FightStage';
import { STAGE_FOE, STAGE_HERO } from './fightStageUtils';
import type { StageBeat, StagePop } from './fightStageUtils';
import { HeroGearProvider } from './HeroFigure';

const hero = { name: 'Ragnar', hp: 90, maxHp: 100 };
const wolf: StageFoe = { id: 'wolf', name: 'Young Wolf', hp: 30, maxHp: 40, imageSrc: '/wolf.webp' };
const boar: StageFoe = { id: 'boar', name: 'Wild Boar', hp: 50, maxHp: 50, imageSrc: '/boar.webp' };

function beat(pops: Partial<StagePop>[]): StageBeat {
  return {
    key: 1,
    strikes: [],
    isHeroGuarding: false,
    pops: pops.map((pop) => ({ target: STAGE_HERO, text: '-1', tone: 'damage', delayMs: 0, ...pop })),
  };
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

    const [standing, striking] = outfits(container);
    expect(standing).toEqual([
      'dark_iron_helm', 'linen_gloves', 'linen_chest', 'linen_boots', 'linen_legs', 'body', 'iron_longsword',
    ]);
    expect(striking).toEqual(standing);
  });

  it('draws another player in their own equipment', () => {
    const rival: StageFoe = { id: STAGE_FOE, name: 'Valkyr', hp: 10, maxHp: 10, gear: { off_hand: 'Ironbark Shield' } };
    const { container } = render(<FightStage hero={hero} foes={[rival]} beats={[]} />);

    const [mine, , theirs] = outfits(container);
    expect(mine).not.toContain('ironbark_shield');
    expect(theirs[0]).toBe('ironbark_shield');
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
    render(<FightStage hero={hero} foes={[wolf]} beats={[beat([
      { text: 'Ward', tone: 'note' }, { text: '-5' }, { text: '-7' }, { text: 'Blocked', tone: 'note' },
    ])]} />);

    const place = (text: string) => {
      const { left, top } = screen.getByText(text).style;
      return [left, top].map((value) => Number(/([-+]) ?(\d+)px/.exec(value)?.slice(1).join('') ?? 0));
    };
    const [[x5, y5], [x7, y7], [, yWard], [, yBlocked]] = ['-5', '-7', 'Ward', 'Blocked'].map(place);
    expect(Math.abs(x5 - x7)).toBeGreaterThan(40);
    expect(yWard).toBeGreaterThan(Math.max(y5, y7));
    expect(yBlocked).toBeGreaterThan(yWard);
  });

  it('marks a monster that has announced its attack', () => {
    const { container } = render(<FightStage hero={hero} foes={[wolf, { ...boar, isPreparing: true }]} beats={[]} />);

    const preparing = container.querySelectorAll('.stage-preparing');
    expect(preparing).toHaveLength(1);
    expect(preparing[0].querySelector('img')?.getAttribute('src')).toBe('/boar.webp');
  });
});
