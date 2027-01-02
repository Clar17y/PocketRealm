'use client';

import { useEffect, useRef, useState } from 'react';
import { zoneImageSrc } from '@/lib/assets';
import { canAnimate } from '../combat/figureMotion';
import { useHeroGear } from '../combat/HeroFigure';
import { STAGE } from './drawStage';
import { loadPictures, readInBrowser } from './pictures';
import { SceneShow } from './play';
import type { SceneEnd } from './play';
import type { Stage } from './roadScenes.types';
import { picturesOf } from './signs';
import { STAGINGS } from './stagings';
import { zoneLook } from './zoneLooks.constants';

/** The picture of the zone is this much wider than the stage, so that it can move a little with the view. */
const SPARE = 0.3;
/** What is far away moves more slowly. */
const DISTANCE = 0.2;

interface RoadSceneStageProps {
  sceneKey: string;
  zoneName: string;
  /** Once the player has decided. */
  end: SceneEnd | null;
  /** What came of it has been played, or the player has skipped it. */
  isPlayed: boolean;
  onPlayed: () => void;
}

/**
 * The picture of a road scene, as wide as its window: everybody comes in and moves, and what comes of the choice is played.
 * For a scene that the website doesn't know yet it only shows the zone.
 */
export function RoadSceneStage({ sceneKey, zoneName, end, isPlayed, onPlayed }: RoadSceneStageProps) {
  const worn = useHeroGear();
  // The game can load the equipment again meanwhile. That must not begin the scene again.
  const [gear] = useState(worn);
  const look = zoneLook(zoneName);
  const staging = STAGINGS[sceneKey];
  const [hasPicture, setHasPicture] = useState(true);
  const everything = useRef<HTMLDivElement>(null);
  const distance = useRef<HTMLImageElement>(null);
  const night = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const show = useRef<SceneShow | null>(null);

  useEffect(() => {
    const area = canvas.current;
    // Tests have no canvas to draw on, and no animations either.
    const context = area && 'animate' in area ? area.getContext('2d') : null;
    if (!staging || !context) return;

    const onMoment = ({ camera, quake, dusk }: Stage) => {
      const way = Math.max(0, Math.min(SPARE, (camera * DISTANCE) / STAGE.width));
      if (distance.current) distance.current.style.transform = `translateX(${(-way / (1 + SPARE)) * 100}%)`;
      if (everything.current) everything.current.style.transform = `translateX(${(quake / STAGE.width) * 100}%)`;
      if (night.current) night.current.style.opacity = `${dusk}`;
    };
    const current = new SceneShow(context, staging, look, canAnimate(area), onMoment);
    show.current = current;
    const names = [...Object.values(staging.cast).map(({ picture }) => picture), ...(staging.more ?? [])];
    void loadPictures(names, gear, readInBrowser).then((pictures) => {
      if (show.current !== current) return;
      current.add(pictures);
      current.start();
    });
    return () => {
      current.stop();
      show.current = null;
    };
  }, [staging, look, gear]);

  useEffect(() => {
    if (!end) return;
    const { current } = show;
    if (!current) {
      onPlayed();
      return;
    }
    void loadPictures(picturesOf(end.result), {}, readInBrowser).then((pictures) => current.add(pictures));
    current.play(end, onPlayed);
  }, [end, onPlayed]);

  useEffect(() => {
    if (isPlayed) show.current?.skip();
  }, [isPlayed]);

  if (!hasPicture && !staging) return null;
  return (
    <div
      className="relative overflow-hidden border-b border-[var(--rpg-border)] bg-[var(--rpg-background)]"
      style={{ aspectRatio: `${STAGE.width} / ${STAGE.height}` }}
      onClick={end ? onPlayed : undefined}
    >
      <div ref={everything} className="absolute inset-0">
        {hasPicture && (
          <img
            ref={distance}
            src={zoneImageSrc(zoneName)}
            alt=""
            className="absolute left-0 top-0 h-full max-w-none object-cover"
            style={{ width: `${(1 + SPARE) * 100}%`, objectPosition: `50% ${look.view}%` }}
            onError={() => setHasPicture(false)}
          />
        )}
        {staging && (
          <>
            <canvas
              ref={canvas}
              width={STAGE.width}
              height={STAGE.height}
              aria-hidden
              className="image-rendering-pixelated absolute inset-0 h-full w-full"
            />
            <div ref={night} className="absolute inset-0 bg-[#1a1248] opacity-0 mix-blend-multiply" />
          </>
        )}
      </div>
      {end && !isPlayed && (
        <button
          type="button"
          onClick={onPlayed}
          className="absolute bottom-1 right-1 rounded bg-black/60 px-2 py-0.5 text-xs text-[var(--rpg-text-primary)]"
        >
          Skip
        </button>
      )}
    </div>
  );
}
