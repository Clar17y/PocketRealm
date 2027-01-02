'use client';

import { useEffect, useRef } from 'react';
import { canAnimate, placeIn } from './figureMotion';
import { STAGE_HERO } from './fightStageUtils';
import type { TimedBeat } from './fightStageUtils';
import { FIGURE_PX, sceneOf, StageShow } from './stageShow';

interface StageEffectsProps {
  /** The latest moves. Their animations play once, when they arrive. */
  beat?: TimedBeat;
  pace: number;
  isDuel: boolean;
}

/** Arrows, magic bolts and the traces of blades: a layer over the whole stage, in pixels as large as those of the hero. */
export function StageEffects({ beat, pace, isDuel }: StageEffectsProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const showRef = useRef<StageShow | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = canvas?.parentElement;
    if (!beat || !stage || !canAnimate(canvas)) return;

    const figures = new Map([...stage.querySelectorAll<HTMLElement>('[data-figure]')]
      .map((element) => [element.dataset.figure, element]));
    const area = stage.getBoundingClientRect();
    const pixelSize = (figures.get(STAGE_HERO)?.clientWidth ?? 0) / FIGURE_PX;
    if (pixelSize === 0) return;
    const figureOf = (id: string) => {
      const element = figures.get(id);
      return element && placeIn(stage, element, pixelSize);
    };

    const show = (showRef.current ??= new StageShow(canvas));
    show.cutShort();
    show.resize(Math.ceil(area.width / pixelSize), Math.ceil(area.height / pixelSize), pixelSize);
    for (const move of beat.moves) {
      const scene = sceneOf(move, figureOf, isDuel);
      if (scene) show.add(scene, move.look, move.startsAt, pace);
    }
    // A beat plays once, when it arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beat?.key]);

  useEffect(() => () => showRef.current?.stop(), []);

  return (
    <canvas
      ref={canvasRef}
      width={0}
      height={0}
      aria-hidden
      // In front of the figures, behind the numbers.
      className="pointer-events-none absolute left-0 top-0 z-[15] image-rendering-pixelated"
    />
  );
}
