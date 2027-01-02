import { BASE_ACTION_DEFINITIONS } from '@pocketrealm/shared/constants/combatActionDefinitions';
import type { ExpeditionRoundLog, MobTelegraphEntry, PlayerAttackEntry } from '@pocketrealm/shared';
import type { LastCombatLogEntry } from '@/app/game/gameController.types';
import type { Outcome } from './animations/animations.types';

export const STAGE_HERO = 'hero';
/** The only opponent of a single fight. In a room every monster goes by its own id. */
export const STAGE_FOE = 'foe';
const ALLY = 'ally-';

/** Somebody who fights beside the hero, in a raid. */
export function stageAlly(id: string): string {
  return `${ALLY}${id}`;
}

/** The hero and those who fight beside them stand on the left, all others on the right. */
export function isHeroSide(id: string): boolean {
  return id === STAGE_HERO || id.startsWith(ALLY);
}

/** A number or a word that rises from a figure. */
export interface StagePop {
  target: string;
  text: string;
  tone: 'damage' | 'critical' | 'heal' | 'note';
  /** What it adds to the health of the figure, or takes from it. */
  hp?: number;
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
  /** The move of a monster in a room, after those of the players. */
  isAnswer?: boolean;
}

/** What the stage shows at once: one line of a single fight, or one round in a room. */
export interface StageBeat {
  key: number;
  moves: StageMove[];
  /** Who holds up a shield or a weapon to defend, for the whole beat. */
  guarding: string[];
}

/** An attack that a monster has announced and not made yet. */
export type StageWarning = Pick<MobTelegraphEntry, 'actionLabel' | 'damageType' | 'expectedDamage'>;

const RESOURCE_SUFFIX = { stamina: ' STA', mana: ' MP' } as const;
const LOST_MOVES = { staggered: 'Staggered', pinned: 'Pinned' } as const;

function damagePop(target: string, damage: number, isCritical = false): StagePop {
  return { target, text: `-${damage}`, tone: isCritical ? 'critical' : 'damage', hp: -damage };
}

function healPop(target: string, amount: number): StagePop {
  return { target, text: `+${amount}`, tone: 'heal', hp: amount };
}

function notePop(target: string, text: string): StagePop {
  return { target, text, tone: 'note' };
}

function missPop(target: string): StagePop {
  return notePop(target, isHeroSide(target) ? 'Dodged' : 'Miss');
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
    const { healAmount, healResourceType: resource = 'hp' } = entry;
    pops.push(resource === 'hp'
      ? healPop(actor, healAmount)
      : { target: actor, text: `+${healAmount}${RESOURCE_SUFFIX[resource]}`, tone: 'heal' });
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

  const isGuarding = log.some(({ round, actor: by, action }) =>
    round === entry.round && by === 'combatantA' && action === 'defend');
  return { key: index, moves, guarding: isGuarding ? [STAGE_HERO] : [] };
}

/** What the opponent of a single fight has announced, until its own move in the same round. */
export function warningAt(log: readonly LastCombatLogEntry[], index: number): StageWarning | undefined {
  const round = log.slice(0, index + 1).filter((entry) => entry.round === log[index].round);
  const announced = round.findIndex(({ action }) => action === 'announce');
  if (announced < 0 || round.slice(announced + 1).some(({ actor }) => actor === 'combatantB')) return undefined;
  const { actionName = 'Strong attack', announcement } = round[announced];
  return { actionLabel: actionName, ...announcement };
}

/** The attack of a player in a room: its log has a line for every monster that it was aimed at. */
function attackOf(by: string, hits: PlayerAttackEntry[], isSecondHit: boolean): StageMove {
  const [{ actionId, actionLabel }] = hits;
  const move: StageMove = { by, actionId, label: actionLabel, targets: [], pops: [], isSecondHit };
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

/** Who is who on the stage, by the ids of a log. */
export type FigureOf = (playerId: string) => string;
const ONLY_HERO: FigureOf = () => STAGE_HERO;

/** One round in a room: first what the players do, then the answers of all monsters, then the wounds that bleed on. */
export function beatOfRound(log: ExpeditionRoundLog, figureOf = ONLY_HERO): StageBeat {
  const { playerAttacks, defences, healing, effectTicks, mobActions } = log.phases;
  const moves: StageMove[] = defences.map(({ playerId, actionId, actionLabel }) => (
    { by: figureOf(playerId), actionId, label: actionLabel, targets: [], pops: [] }
  ));

  const attacks = new Map<string, PlayerAttackEntry[]>();
  for (const entry of playerAttacks) {
    const by = figureOf(entry.playerId);
    if (entry.entryType === 'exhausted') {
      const { fallbackActionId: actionId, fallbackActionLabel: label } = entry;
      moves.push({ by, actionId, label, targets: [], pops: [notePop(by, 'Exhausted')] });
    } else if (entry.entryType !== 'defensive') {
      attacks.set(by, [...attacks.get(by) ?? [], entry]);
    }
  }
  const guarding = moves.map(({ by }) => by);
  for (const [by, hits] of attacks) {
    for (const isSecondHit of [false, true]) {
      // Only a second hit has no roll.
      const ownHits = hits.filter(({ hitRollValue }) => (hitRollValue === undefined) === isSecondHit);
      if (ownHits.length > 0) moves.push(attackOf(by, ownHits, isSecondHit));
    }
  }

  for (const { playerId, targetPlayerId, actionLabel, amountHealed } of healing) {
    const by = figureOf(playerId);
    const target = figureOf(targetPlayerId);
    const label = actionLabel.replace(' (splash)', '');
    const actionId = actionIdOf(label);
    const pops = amountHealed > 0 ? [healPop(target, amountHealed)] : [];
    const targets: StageMove['targets'] = target === by ? [] : [{ id: target, outcome: 'healed' }];
    // A buff that is also a defence has a line in both lists, and a heal has one for each who gets a part of it.
    const own = moves.find((move) => move.by === by && move.actionId === actionId);
    if (own) {
      own.pops.push(...pops);
      own.targets.push(...targets);
    } else {
      moves.push({ by, actionId, label, targets, pops });
    }
  }

  for (const { mobId, actionId, actionLabel, targets: hits } of mobActions) {
    if (actionId in LOST_MOVES) {
      moves.push({ ...effectOn(mobId, actionLabel, [notePop(mobId, actionLabel)]), isAnswer: true });
      continue;
    }
    const move: StageMove = { by: mobId, actionId, label: actionLabel, targets: [], pops: [], isAnswer: true };
    if (hits.length === 0) move.pops.push(notePop(mobId, actionLabel));
    for (const { playerId, blocked, dodged, damageTaken } of hits) {
      const id = figureOf(playerId);
      const outcome = blocked ? 'blocked' : dodged ? 'miss' : 'hit';
      move.targets.push({ id, outcome });
      move.pops.push(outcome === 'blocked' ? notePop(id, 'Blocked')
        : outcome === 'miss' ? missPop(id) : damagePop(id, damageTaken));
    }
    moves.push(move);
  }

  for (const { targetType, targetId, effectName, damage } of effectTicks) {
    const id = targetType === 'mob' ? targetId : figureOf(targetId);
    moves.push(effectOn(id, effectName, [damagePop(id, damage)]));
  }

  return { key: log.round, moves: withoutRepeatedWords(moves), guarding };
}

/** So many rounds can still have numbers rising on the stage. */
const SHOWN_ROUNDS = 2;

export function beatsOfRounds(logs: readonly ExpeditionRoundLog[], figureOf?: FigureOf): StageBeat[] {
  return logs.slice(-SHOWN_ROUNDS).map((log) => beatOfRound(log, figureOf));
}

/** The moves of players have a picture, those of monsters have none. */
export function isPlayerMove(actionId?: string): boolean {
  return actionId !== undefined && actionId in BASE_ACTION_DEFINITIONS;
}
