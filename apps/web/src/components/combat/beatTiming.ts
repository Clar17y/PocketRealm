import { BASE_ACTION_DEFINITIONS } from '@pocketrealm/shared/constants/combatActionDefinitions';
import type { Look } from './animations/animations.types';
import { isHeroSide } from './fightStageUtils';
import type { StageBeat, StageMove } from './fightStageUtils';

/** So long the stage shows a round in a room before the next one comes. */
export const ROUND_MS = 1200;
/** In a raid up to five on each side have their turn. */
export const RAID_ROUND_MS = 2300;

/** The members of a party begin one after the other, without waiting for each other. */
const MEMBER_GAP_MS = 170;
/** A second blow begins when the first has landed. A second arrow flies right behind the first. */
const SECOND_BLOW_PAUSE_MS = 90;
const SECOND_SHOT_MS = 150;
/** In a room all monsters answer in the same round, one after the other, once the attacks of the players have landed. */
const ANSWER_DELAY_MS = 480;
const ANSWER_PAUSE_MS = 160;
const ANSWER_GAP_MS = 160;
/** However many they are, the last one begins so long after the first: a share of the round. */
const ANSWERS_SHARE = 0.25;
/** So long before the end everything has landed, so that the last number and the health bar still belong to this round. */
const REST_MS = 100;
/** After the last blow in a room a player stays a moment with the monster, and then runs back. */
export const STAY_MS = 100;
export const RETURN_MS = 190;

/** A move with its animation, and when that begins and lands, in milliseconds after the beat. */
export interface TimedMove extends StageMove {
  look: Look;
  startsAt: number;
  landsAt: number;
}

export interface TimedBeat extends StageBeat {
  moves: TimedMove[];
}

/** The health of a figure from a moment on, in milliseconds after the beat. */
export interface HealthStep {
  at: number;
  hp: number;
}

function lastLandingOf(moves: TimedMove[]): number {
  return Math.max(0, ...moves.map(({ landsAt }) => landsAt));
}

/**
 * Lets each move begin when it is its turn: the players with their second hits, then the monsters, each side one
 * after the other, and at last the wounds that bleed on.
 */
export function timeBeat(beat: StageBeat, lookOf: (move: StageMove) => Look, roundMs = ROUND_MS): TimedBeat {
  const lastLandingMs = roundMs - REST_MS;
  const begin = (move: StageMove, startsAt: number): TimedMove => {
    const look = lookOf(move);
    return { ...move, look, startsAt, landsAt: startsAt + look.landsMs };
  };

  const acting = beat.moves.filter(({ actionId, isAnswer }) => actionId && !isAnswer);
  const own = [...new Set(acting.map(({ by }) => by))].flatMap((by, index) => {
    const startsAt = index * MEMBER_GAP_MS;
    const moves = acting.filter((move) => move.by === by);
    const first = moves.filter(({ isSecondHit }) => !isSecondHit).map((move) => begin(move, startsAt));
    const second = moves.filter(({ isSecondHit }) => isSecondHit).map((move) => {
      const isBlow = lookOf(move).stance === 'charge';
      return begin(move, isBlow ? lastLandingOf(first) + SECOND_BLOW_PAUSE_MS : startsAt + SECOND_SHOT_MS);
    });
    return [...first, ...second];
  });

  const answers = beat.moves.filter(({ isAnswer }) => isAnswer);
  const firstAt = Math.max(ANSWER_DELAY_MS, lastLandingOf(own) + ANSWER_PAUSE_MS);
  // Nothing hits the place of somebody who is still on the way back.
  const away = own.filter(({ look }) => look.stance === 'charge');
  const backAt = away.length > 0 ? lastLandingOf(away) + STAY_MS + RETURN_MS : 0;
  const gap = Math.min(
    ANSWER_GAP_MS,
    Math.min(roundMs * ANSWERS_SHARE, lastLandingMs - backAt) / Math.max(1, answers.length - 1),
  );
  const fight = [...own, ...answers.map((move, index) => {
    // After a slow attack time is short. The answers then begin while it is still on its way, and land after it.
    const latestAt = lastLandingMs - (answers.length - 1 - index) * gap - lookOf(move).landsMs;
    return begin(move, Math.min(firstAt + index * gap, latestAt));
  })];

  // A wound waits for everybody who acts. In a single fight it has a beat of its own.
  const woundsAt = fight.length > 0 ? lastLandingOf(fight) + ANSWER_PAUSE_MS : 0;
  const wounds = beat.moves.filter(({ actionId, isAnswer }) => !actionId && !isAnswer)
    .map((move) => begin(move, Math.min(woundsAt, lastLandingMs - lookOf(move).landsMs)));
  return { ...beat, moves: [...fight, ...wounds] };
}

/** What a move adds to the health of a figure, or takes from it. */
export function changeOf({ pops }: StageMove, id: string): number {
  return pops.reduce((sum, { target, hp = 0 }) => (target === id ? sum + hp : sum), 0);
}

/**
 * How the health of a figure changes: with every blow and every heal, when it lands. `to` is what the server says
 * in the end. What no number tells, such as the blood that a monster drinks, comes with the last step.
 */
export function healthSteps(beat: TimedBeat | undefined, id: string, from: number, to: number): HealthStep[] {
  if (!beat || from === to) return [];
  const moves = beat.moves
    .filter((move) => changeOf(move, id) !== 0 || (move.by === id && move.actionId))
    .sort((one, other) => one.landsAt - other.landsAt);
  let hp = from;
  return moves.map((move, index) => {
    // Nobody falls who still stands in the end.
    hp = Math.max(to > 0 ? 1 : 0, hp + changeOf(move, id));
    return { at: move.landsAt, hp: index === moves.length - 1 ? to : hp };
  });
}

/**
 * When a figure flashes because it is hurt: together with the first on its side, or not at all. More than three
 * flashes a second can trigger seizures, and a party has five attacks in a round.
 */
export function flashesAt(beat: TimedBeat, id: string): number | undefined {
  const hurting = beat.moves.flatMap(({ landsAt, pops }) => (
    pops.filter(({ target, hp = 0 }) => hp < 0 && isHeroSide(target) === isHeroSide(id))
      .map(({ target }) => ({ target, landsAt }))
  ));
  const firstAt = Math.min(...hurting.map(({ landsAt }) => landsAt));
  return hurting.some(({ target, landsAt }) => target === id && landsAt === firstAt) ? firstAt : undefined;
}

/**
 * When the effects on a figure change: with the move that brings them, or else with the first one that is aimed at it.
 * A monster that aims at nobody does something to itself. And where nobody aims at a monster, it is its own attack
 * that was countered.
 */
export function effectsLandAt(
  beat: TimedBeat | undefined, id: string, effects: { name: string }[] = [],
): number | undefined {
  const moves = beat?.moves.filter(({ actionId, isSecondHit }) => actionId && !isSecondHit) ?? [];
  const own = moves.find(({ by, isAnswer }) => by === id && isAnswer);
  if (own?.targets.length === 0) return own.landsAt;

  const aimed = moves.filter(({ targets }) => targets.some((target) => target.id === id));
  const bringing = aimed.filter(({ actionId = '' }) => (
    effects.some(({ name }) => name === BASE_ACTION_DEFINITIONS[actionId]?.effect?.name)
  ));
  return bringing.length > 0 ? lastLandingOf(bringing) : (aimed[0] ?? own)?.landsAt;
}
