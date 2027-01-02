import { BASE_ACTION_DEFINITIONS } from '@pocketrealm/shared/constants/combatActionDefinitions';
import type { ExpeditionRoundLog, MobTelegraphEntry, PlayerAttackEntry } from '@pocketrealm/shared';
import type { LastCombatLogEntry } from '@/app/game/gameController.types';
import type { Look, Outcome } from './animations/animations.types';

export const STAGE_HERO = 'hero';
/** The only opponent of a single fight. In a room every monster goes by its own id. */
export const STAGE_FOE = 'foe';

/** So long the stage shows a round in a room before the next one comes. */
export const ROUND_MS = 1200;

/** A second blow begins when the first has landed. A second arrow flies right behind the first. */
const SECOND_BLOW_PAUSE_MS = 90;
const SECOND_SHOT_MS = 150;
/** In a room all monsters answer in the same round, one after the other, once the player's attack has landed. */
const ANSWER_DELAY_MS = 480;
const ANSWER_PAUSE_MS = 160;
const ANSWER_GAP_MS = 160;
/** However many they are, the last one begins so long after the first. */
const ANSWERS_MS = 300;
/** Then the last answer has landed, so that its number and the health bar still belong to this round. */
const LAST_LANDING_MS = ROUND_MS - 100;
/** After its last blow in a room the hero stays a moment with the monster, and then runs back. */
export const STAY_MS = 100;
export const RETURN_MS = 190;

/** A number or a word that rises from a figure. */
export interface StagePop {
  target: string;
  text: string;
  tone: 'damage' | 'critical' | 'heal' | 'note';
}

/** What one fighter does, or an effect that goes on by itself. */
export interface StageMove {
  by: string;
  /** Missing for an effect: nobody does anything, the wound just bleeds on. */
  actionId?: string;
  label: string;
  targets: { id: string; outcome: Outcome }[];
  /** They rise when the move lands. */
  pops: StagePop[];
  isSecondHit?: boolean;
  /** The move of a monster in a room, after that of the player. */
  isAnswer?: boolean;
}

/** What the stage shows at once: one line of a single fight, or one round in a room. */
export interface StageBeat {
  key: number;
  moves: StageMove[];
  isHeroGuarding: boolean;
}

/** A move with its animation, and when that begins and lands, in milliseconds after the beat. */
export interface TimedMove extends StageMove {
  look: Look;
  startsAt: number;
  landsAt: number;
}

export interface TimedBeat extends StageBeat {
  moves: TimedMove[];
}

/** An attack that a monster has announced and not made yet. */
export type StageWarning = Pick<MobTelegraphEntry, 'actionLabel' | 'damageType' | 'expectedDamage'>;

const RESOURCE_SUFFIX = { hp: '', stamina: ' STA', mana: ' MP' } as const;
const LOST_MOVES = { staggered: 'Staggered', pinned: 'Pinned' } as const;

function damagePop(target: string, damage: number, isCritical = false): StagePop {
  return { target, text: `-${damage}`, tone: isCritical ? 'critical' : 'damage' };
}

function notePop(target: string, text: string): StagePop {
  return { target, text, tone: 'note' };
}

function missPop(target: string): StagePop {
  return notePop(target, target === STAGE_HERO ? 'Dodged' : 'Miss');
}

function isDamage({ tone }: StagePop): boolean {
  return tone === 'damage' || tone === 'critical';
}

/** Nobody acts: a wound bleeds on, or a monster has lost its move. */
function effectOn(id: string, label: string, pops: StagePop[]): StageMove {
  return { by: id, label, targets: [{ id, outcome: 'hit' }], pops };
}

/** The line at `index` of a single fight: an attack, a bleeding wound, a potion. */
export function beatOfLogEntry(log: readonly LastCombatLogEntry[], index: number): StageBeat {
  const entry = log[index];
  const isHero = entry.actor === 'combatantA';
  const [actor, opponent] = isHero ? [STAGE_HERO, STAGE_FOE] : [STAGE_FOE, STAGE_HERO];
  const lostMove = entry.forcedActionReason && LOST_MOVES[entry.forcedActionReason];

  // Counter or Ward stopped the attack: the log then has no roll for it.
  const isBlocked = entry.roll === undefined && entry.action !== 'defend'
    && !!entry.interactionResult?.includes(isHero ? 'A blocked' : 'B blocked');
  const isAttack = isBlocked || entry.doubleHit || entry.roll !== undefined;

  const pops: StagePop[] = [];
  if (isBlocked) pops.push(notePop(opponent, 'Blocked'));
  else if (entry.damage) pops.push(damagePop(opponent, entry.damage, entry.isCritical));
  else if (isAttack) pops.push(missPop(opponent));
  if (entry.healAmount) {
    pops.push({
      target: actor,
      text: `+${entry.healAmount}${RESOURCE_SUFFIX[entry.healResourceType ?? 'hp']}`,
      tone: 'heal',
    });
  }
  if (entry.wasExhausted) pops.push(notePop(actor, 'Exhausted'));
  if (lostMove) pops.push(notePop(actor, lostMove));

  const moves: StageMove[] = [];
  const label = entry.actionName ?? entry.spellName ?? '';
  if (lostMove) {
    moves.push(effectOn(actor, lostMove, pops));
  } else if (!isAttack && (entry.damage || (entry.action === 'spell' && !entry.actionId))) {
    // Damage and healing without an action come from an effect such as bleeding.
    moves.push(effectOn(entry.damage ? opponent : actor, label, pops));
  } else if (isAttack || entry.spellName || entry.action === 'defend' || pops.length > 0) {
    // All other lines only tell something: that a fighter falls, or that there is no potion left.
    const isAimed = isAttack || entry.effectsApplied?.some(({ target }) => target !== entry.actor);
    const outcome = isBlocked ? 'blocked' : isAttack && !entry.damage ? 'miss' : 'hit';
    moves.push({
      by: actor,
      actionId: entry.actionId ?? entry.action,
      label,
      targets: isAimed ? [{ id: opponent, outcome }] : [],
      pops,
    });
  }

  return {
    key: index,
    moves,
    isHeroGuarding: log.some(({ round, actor: by, action }) =>
      round === entry.round && by === 'combatantA' && action === 'defend'),
  };
}

/** What the opponent of a single fight has announced, until its own move in the same round. */
export function warningAt(log: readonly LastCombatLogEntry[], index: number): StageWarning | undefined {
  const round = log.slice(0, index + 1).filter((entry) => entry.round === log[index].round);
  const announced = round.findIndex(({ action }) => action === 'announce');
  if (announced < 0 || round.slice(announced + 1).some(({ actor }) => actor === 'combatantB')) return undefined;
  const { actionName = 'Strong attack', announcement } = round[announced];
  return { actionLabel: actionName, ...announcement };
}

/** The player's attack in a room: its log has a line for every monster that it was aimed at. */
function attackOf(hits: PlayerAttackEntry[], isSecondHit: boolean): StageMove {
  const [{ actionId, actionLabel }] = hits;
  const move: StageMove = { by: STAGE_HERO, actionId, label: actionLabel, targets: [], pops: [], isSecondHit };
  const land = (id: string, damage: number, isCritical?: boolean) => {
    move.targets.push({ id, outcome: 'hit' });
    move.pops.push(damagePop(id, damage, isCritical));
  };

  for (const { targetMobId, hit, totalDamage, crit, splashCascade = [] } of hits) {
    if (!targetMobId) continue;
    const aimedBefore = move.targets.length;
    // A missed attack bounces on. Its damage is then that of the bounce.
    if (hit && totalDamage && splashCascade.length === 0) land(targetMobId, totalDamage, crit);
    else move.pops.push(missPop(targetMobId));
    for (const bounce of splashCascade) {
      if (bounce.hit && bounce.targetMobId && bounce.totalDamage) land(bounce.targetMobId, bounce.totalDamage, bounce.crit);
    }
    // An arrow that bounces flies only to the one that it hits.
    if (move.targets.length === aimedBefore) move.targets.push({ id: targetMobId, outcome: 'miss' });
  }
  return move;
}

/** In a room, the log of a heal, a buff or a potion has no id, only the name that the player reads. */
const POTION_WORDS: [words: RegExp, actionId: string][] = [
  [/health/i, 'use_hp_potion'],
  [/cleans|antivenom/i, 'use_cleanse_potion'],
  [/resist/i, 'use_resist_potion'],
  [/elixir/i, 'use_elixir_of_power'],
];

export function actionIdOf(label: string): string {
  return Object.values(BASE_ACTION_DEFINITIONS).find(({ name }) => name === label)?.id
    ?? POTION_WORDS.find(([words]) => words.test(label))?.[1]
    ?? label;
}

/** Who dodges three monsters in one round reads it once. */
function withoutRepeatedWords(moves: StageMove[]): StageMove[] {
  const read = new Set<string>();
  const isNew = ({ target, text, tone }: StagePop) => {
    const word = `${target} ${text}`;
    const isRepeated = tone === 'note' && read.has(word);
    read.add(word);
    return !isRepeated;
  };
  return moves.map((move) => ({ ...move, pops: move.pops.filter(isNew) }));
}

/** One round in a room: first the player's move, then the answers of all monsters. */
export function beatOfRound(log: ExpeditionRoundLog): StageBeat {
  const { playerAttacks, defences, healing, effectTicks, mobActions } = log.phases;
  const moves: StageMove[] = defences.map(({ actionId, actionLabel }) => (
    { by: STAGE_HERO, actionId, label: actionLabel, targets: [], pops: [] }
  ));

  const hits: PlayerAttackEntry[] = [];
  for (const entry of playerAttacks) {
    if (entry.entryType === 'exhausted') {
      const { fallbackActionId: actionId, fallbackActionLabel: label } = entry;
      moves.push({ by: STAGE_HERO, actionId, label, targets: [], pops: [notePop(STAGE_HERO, 'Exhausted')] });
    } else if (entry.entryType !== 'defensive') {
      hits.push(entry);
    }
  }
  const isHeroGuarding = moves.length > 0;
  for (const isSecondHit of [false, true]) {
    // Only a second hit has no roll.
    const ownHits = hits.filter(({ hitRollValue }) => (hitRollValue === undefined) === isSecondHit);
    if (ownHits.length > 0) moves.push(attackOf(ownHits, isSecondHit));
  }

  for (const { actionLabel, amountHealed } of healing) {
    const actionId = actionIdOf(actionLabel);
    // A buff that is also a defence has a line in both lists.
    if (amountHealed === 0 && moves.some((move) => move.actionId === actionId)) continue;
    moves.push({
      by: STAGE_HERO,
      actionId,
      label: actionLabel,
      targets: [],
      pops: amountHealed > 0 ? [{ target: STAGE_HERO, text: `+${amountHealed}`, tone: 'heal' }] : [],
    });
  }
  for (const { targetType, targetId, effectName, damage } of effectTicks) {
    const id = targetType === 'mob' ? targetId : STAGE_HERO;
    moves.push(effectOn(id, effectName, [damagePop(id, damage)]));
  }

  for (const { mobId, actionId, actionLabel, targets: [hit] } of mobActions) {
    if (actionId in LOST_MOVES) {
      moves.push({ ...effectOn(mobId, actionLabel, [notePop(mobId, actionLabel)]), isAnswer: true });
      continue;
    }
    const outcome = hit?.blocked ? 'blocked' : hit?.dodged ? 'miss' : 'hit';
    const pop = !hit ? notePop(mobId, actionLabel)
      : outcome === 'blocked' ? notePop(STAGE_HERO, 'Blocked')
        : outcome === 'miss' ? missPop(STAGE_HERO) : damagePop(STAGE_HERO, hit.damageTaken);
    moves.push({
      by: mobId,
      actionId,
      label: actionLabel,
      targets: hit ? [{ id: STAGE_HERO, outcome }] : [],
      pops: [pop],
      isAnswer: true,
    });
  }

  return { key: log.round, moves: withoutRepeatedWords(moves), isHeroGuarding };
}

/** So many rounds can still have numbers rising on the stage. */
const SHOWN_ROUNDS = 2;

export function beatsOfRounds(logs: readonly ExpeditionRoundLog[]): StageBeat[] {
  return logs.slice(-SHOWN_ROUNDS).map(beatOfRound);
}

/** Lets each move begin when it is its turn: the player, a second hit, then the monsters one after the other. */
export function timeBeat(beat: StageBeat, lookOf: (move: StageMove) => Look): TimedBeat {
  const begin = (move: StageMove, startsAt: number): TimedMove => {
    const look = lookOf(move);
    return { ...move, look, startsAt, landsAt: startsAt + look.landsMs };
  };
  const lastLandingOf = (moves: TimedMove[]) => Math.max(0, ...moves.map(({ landsAt }) => landsAt));

  const own = beat.moves.filter(({ isAnswer, isSecondHit }) => !isAnswer && !isSecondHit).map((move) => begin(move, 0));
  own.push(...beat.moves.filter(({ isSecondHit }) => isSecondHit).map((move) => {
    const isBlow = lookOf(move).stance === 'charge';
    return begin(move, isBlow ? lastLandingOf(own) + SECOND_BLOW_PAUSE_MS : SECOND_SHOT_MS);
  }));
  const answers = beat.moves.filter(({ isAnswer }) => isAnswer);
  const firstAt = Math.max(ANSWER_DELAY_MS, lastLandingOf(own) + ANSWER_PAUSE_MS);
  // Nothing hits the place of a hero who is still on the way back.
  const isAway = own.some(({ look }) => look.stance === 'charge');
  const backAt = isAway ? lastLandingOf(own) + STAY_MS + RETURN_MS : 0;
  const gap = Math.min(ANSWER_GAP_MS, Math.min(ANSWERS_MS, LAST_LANDING_MS - backAt) / Math.max(1, answers.length - 1));
  return {
    ...beat,
    moves: [...own, ...answers.map((move, index) => {
      // After a slow attack time is short. The answers then begin while it is still on its way, and land after it.
      const latestAt = LAST_LANDING_MS - (answers.length - 1 - index) * gap - lookOf(move).landsMs;
      return begin(move, Math.min(firstAt + index * gap, latestAt));
    })],
  };
}

/** When the health of a figure changes: with the first attack that hurts it, or else with a wound that bleeds on. */
export function damageLandsAt(beat: TimedBeat | undefined, id: string): number | undefined {
  const hurting = beat?.moves.filter(({ pops }) => pops.some((pop) => pop.target === id && isDamage(pop))) ?? [];
  return (hurting.find(({ actionId }) => actionId) ?? hurting.at(0))?.landsAt;
}

/** When the effects on a figure change: with the first move that is aimed at it. */
export function effectsLandAt(beat: TimedBeat | undefined, id: string): number | undefined {
  return beat?.moves.find(({ actionId, targets }) => actionId && targets.some((target) => target.id === id))?.landsAt;
}

/** The moves of players have a picture, those of monsters have none. */
export function isPlayerMove(actionId?: string): boolean {
  return actionId !== undefined && actionId in BASE_ACTION_DEFINITIONS;
}
