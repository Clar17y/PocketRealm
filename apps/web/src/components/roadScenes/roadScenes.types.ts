import type { RoadSceneResult } from '@pocketrealm/shared';
import type { Figure } from '../combat/animations/animations.types';
import type { PixelCanvas, Point, Ramp } from '../combat/animations/pixelCanvas';

/** 1 is to the right, -1 to the left. */
export type Direction = 1 | -1;

/** One pose of somebody or something. */
export interface Picture {
  width: number;
  height: number;
  /** As the canvas stores them, 0 is see-through. */
  pixels: Uint32Array;
  /** The point that stands on the ground, from the upper left corner. */
  foot: Point;
  looks: Direction;
}

/** All poses of everybody in a scene, by the name of the picture. What could not be loaded is missing. */
export type Pictures = ReadonlyMap<string, readonly Picture[]>;

/** Somebody or something on the stage, measured in art pixels. */
export interface Actor {
  /** A name from SCENE_PICTURES or PAINTED, `hero`, `resource:Iron Ore`, or a monster as the game calls it. */
  picture: string;
  pose: string;
  /** Where its middle is. The stage shows 0 to 223, until the camera moves. */
  x: number;
  /** How high it is above the ground. */
  y: number;
  looks: Direction;
  /** In degrees, clockwise. */
  angle: number;
  scale: number;
  /** The higher, the further in front. */
  layer: number;
  /** 1 is solid, 0 invisible, and between them pixels are missing. */
  density: number;
  isBreathing: boolean;
  hasShadow: boolean;
  /** Everything in these colours, from light to dark: a ghost, or somebody who is hit. */
  tint?: Ramp;
  /** What is so far below the ground is hidden: in a pit, in the water. */
  cut?: number;
  /** Goes where somebody else goes, so far beside and above them. */
  heldBy?: { name: string; x: number; y: number };
}

/** What the player can see of a result, each with a sign of its own. */
export type Sign = 'gold' | 'turnsWon' | 'health' | 'cache' | 'camp' | 'effect';

/** The stage when a picture of it is drawn. */
export interface View {
  stage: Stage;
  pictures: Pictures;
  /** The square around somebody, as the fight animations expect it. */
  figureOf: (name: string) => Figure;
  /** The feet of somebody, their middle and the top of their head, from the upper left corner of the stage. */
  placeOf: (name: string) => Point;
  middleOf: (name: string) => Point;
  topOf: (name: string) => Point;
}

export type Drawing = (canvas: PixelCanvas, view: View) => void;

/** One moment of a scene. It is built anew for every picture, by running all acts from the beginning. */
export interface Stage {
  actors: Record<string, Actor>;
  result: RoadSceneResult | null;
  signs: Set<Sign>;
  /** How far the view has moved to the right. */
  camera: number;
  /** How far everything trembles, in art pixels. */
  quake: number;
  /** From 0, as bright as ever, to 1, night. */
  dusk: number;
  /** Water instead of ground, from here to there. */
  water?: { from: number; to: number };
  /** No ground at all, from here to there. */
  gap?: { from: number; to: number };
  behind: Drawing[];
  inFront: Drawing[];
  /** On somebody. Whoever stands in front of them covers it too. */
  on: Record<string, Drawing>;
}

/** A piece of a scene. After its end it runs on with `ms` at `lasts`, so that everything stays as it ended. */
export interface Act {
  lasts: number;
  run: (stage: Stage, ms: number) => void;
}

/** What tells the outcomes of an option apart. `nothing` fits always. */
export type Kind = 'gold' | 'turns' | 'healed' | 'hurt' | 'cache' | 'camp' | 'effect' | 'nothing';

/** How a scene is played. */
export interface Staging {
  cast: Record<string, Actor>;
  /** Pictures of those who are not there from the beginning, such as the ghost of an omen. */
  more?: readonly string[];
  /** What goes on all the time: a fire, a lantern that sways. It counts from the beginning of the scene. */
  always?: Act;
  /** Until everybody is where the text says. */
  opening: Act;
  /**
   * What comes of every option, by its key. With several outcomes the first kind that fits the result is played,
   * and the last one if none does.
   */
  ends: Record<string, Act | Partial<Record<Kind, Act>>>;
}
