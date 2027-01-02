import type { RoadSceneOption, RoadSceneResult } from '@pocketrealm/shared';
import { PixelCanvas } from '../combat/animations/pixelCanvas';
import { drawStage, STAGE, viewOf } from './drawStage';
import type { Act, Picture, Stage, Staging } from './roadScenes.types';
import { endOf } from './signs';
import type { ZoneLook } from './zoneLooks.constants';

/** What the player has chosen, and what came of it. */
export interface SceneEnd {
  option: RoadSceneOption;
  result: RoadSceneResult;
}

interface Moment {
  /** Since the scene has begun. Fires burn and lanterns sway by it. */
  ms: number;
  openingMs: number;
  end?: { act: Act; result: RoadSceneResult; ms: number };
}

/** Builds the stage as it is at one moment. */
export function stageAt({ cast, always, opening }: Staging, { ms, openingMs, end }: Moment): Stage {
  const stage: Stage = {
    actors: Object.fromEntries(Object.entries(cast).map(([name, actor]) => [name, { ...actor }])),
    result: end?.result ?? null,
    signs: new Set(),
    camera: 0,
    quake: 0,
    dusk: 0,
    behind: [],
    inFront: [],
    on: {},
  };
  always?.run(stage, ms);
  opening.run(stage, Math.min(openingMs, opening.lasts));
  end?.act.run(stage, Math.min(end.ms, end.act.lasts));
  return stage;
}

/** Pixel art needs no more than thirty pictures a second. */
const FRAME_MS = 30;
/** No more than this counts for one picture, for example after the page was in the background. */
const LONGEST_FRAME_MS = 100;
/** Who decides before everybody is in their place doesn't have to wait long for it. */
const HURRY = 5;
/** The text comes while the last sign is still fading. */
const EARLY_MS = 600;

/** Plays one scene on a canvas: its opening, then whatever never rests, and at last what came of the choice. */
export class SceneShow {
  private readonly pixels = new PixelCanvas(STAGE.width, STAGE.height);
  private readonly pictures = new Map<string, readonly Picture[]>();
  private readonly moment: Moment = { ms: 0, openingMs: 0 };
  private onPlayed?: () => void;
  private frame = 0;
  private drawnAt = 0;

  /** Without motion it shows everybody in their place, and nothing else. */
  constructor(
    private readonly context: CanvasRenderingContext2D,
    private readonly staging: Staging,
    private readonly look: ZoneLook,
    private readonly isMoving: boolean,
    private readonly onMoment: (stage: Stage) => void,
  ) {}

  add(pictures: ReadonlyMap<string, readonly Picture[]>): void {
    pictures.forEach((poses, name) => this.pictures.set(name, poses));
  }

  start(): void {
    if (!this.isMoving) {
      this.moment.openingMs = Infinity;
      this.draw();
    } else if (!this.frame) {
      this.frame = requestAnimationFrame(this.next);
    }
  }

  /** Plays what came of the choice, and tells when that is over. */
  play({ option, result }: SceneEnd, onPlayed: () => void): void {
    const act = endOf(this.staging, option, result);
    if (!act || !this.isMoving) {
      onPlayed();
      return;
    }
    this.moment.end = { act, result, ms: 0 };
    this.onPlayed = onPlayed;
    // Nobody waits for pictures that are still on their way.
    this.start();
  }

  /** Jumps to the last picture, unless it has told already that the end is over. */
  skip(): void {
    const { end } = this.moment;
    if (!end || !this.onPlayed) return;
    this.moment.openingMs = Infinity;
    end.ms = Infinity;
    this.onPlayed = undefined;
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
  }

  private readonly next = (now: number): void => {
    this.frame = requestAnimationFrame(this.next);
    const passed = Math.min(now - this.drawnAt, LONGEST_FRAME_MS);
    if (passed < FRAME_MS) return;
    this.drawnAt = now;

    const { moment, staging: { opening } } = this;
    const { end } = moment;
    moment.ms += passed;
    if (moment.openingMs < opening.lasts) moment.openingMs += end ? passed * HURRY : passed;
    else if (end) end.ms += passed;
    this.draw();

    if (end && end.ms >= end.act.lasts - EARLY_MS) {
      const { onPlayed } = this;
      this.onPlayed = undefined;
      onPlayed?.();
    }
  };

  private draw(): void {
    const { pixels, moment } = this;
    const stage = stageAt(this.staging, moment);
    drawStage(pixels, viewOf(stage, this.pictures), this.look, moment.ms);
    this.context.putImageData(new ImageData(pixels.bytes, pixels.width, pixels.height), 0, 0);
    this.onMoment(stage);
  }
}
