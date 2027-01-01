import type { ExpeditionRoundLog, MobTelegraphEntry } from '@pocketrealm/shared';
import type { LastCombatLogEntry } from '@/app/game/gameController.types';

export const STAGE_HERO = 'hero';
/** The only opponent of a single fight. In a room every monster goes by its own id. */
export const STAGE_FOE = 'foe';

/** From the first step of an attack until it lands. */
const HIT_DELAY_MS = 130;
/** A second hit begins when the first attack is over. */
const SECOND_HIT_DELAY_MS = 340;
/** In a room all monsters answer in the same round, one after the other. */
const ANSWER_DELAY_MS = 550;
const ANSWER_GAP_MS = 90;

/** A number or a word that rises from a figure. */
export interface StagePop {
  target: string;
  text: string;
  tone: 'damage' | 'critical' | 'heal' | 'note';
  delayMs: number;
}

/** What the stage shows at once: one line of a single fight, or one round in a room. */
export interface StageBeat {
  key: number;
  /** Who steps forward to attack. */
  strikes: { by: string; delayMs: number }[];
  isHeroGuarding: boolean;
  pops: StagePop[];
}

/** An attack that a monster has announced and not made yet. */
export type StageWarning = Pick<MobTelegraphEntry, 'actionLabel' | 'damageType' | 'expectedDamage'>;

const RESOURCE_SUFFIX = { hp: '', stamina: ' STA', mana: ' MP' } as const;

function damagePop(target: string, damage: number, delayMs: number, isCritical = false): StagePop {
  return { target, text: `-${damage}`, tone: isCritical ? 'critical' : 'damage', delayMs };
}

function notePop(target: string, text: string, delayMs = 0): StagePop {
  return { target, text, tone: 'note', delayMs };
}

function missPop(target: string, delayMs: number): StagePop {
  return notePop(target, target === STAGE_HERO ? 'Dodged' : 'Miss', delayMs);
}

/** Who dodges three monsters in one round reads it once. */
function withoutRepeatedWords(pops: StagePop[]): StagePop[] {
  return pops.filter((pop, index) => pop.tone !== 'note'
    || pops.findIndex(({ target, text }) => target === pop.target && text === pop.text) === index);
}

/** The line at `index` of a single fight: an attack, a bleeding wound, a potion. */
export function beatOfLogEntry(log: readonly LastCombatLogEntry[], index: number): StageBeat {
  const entry = log[index];
  const isHero = entry.actor === 'combatantA';
  const [actor, target] = isHero ? [STAGE_HERO, STAGE_FOE] : [STAGE_FOE, STAGE_HERO];
  const beat: StageBeat = {
    key: index,
    strikes: [],
    isHeroGuarding: log.some(({ round, actor: by, action }) =>
      round === entry.round && by === 'combatantA' && action === 'defend'),
    pops: [],
  };

  // Counter or Ward stopped the attack: the log then has no roll for it.
  const isBlocked = entry.roll === undefined && entry.action !== 'defend'
    && !!entry.interactionResult?.includes(isHero ? 'A blocked' : 'B blocked');
  // Other damage without a roll comes from an effect such as bleeding, nobody attacks.
  const isAttack = isBlocked || entry.doubleHit || entry.roll !== undefined;
  const delayMs = isAttack ? HIT_DELAY_MS : 0;

  if (isAttack) beat.strikes.push({ by: actor, delayMs: 0 });
  if (isBlocked) beat.pops.push(notePop(target, 'Blocked', delayMs));
  else if (entry.damage) beat.pops.push(damagePop(target, entry.damage, delayMs, entry.isCritical));
  else if (isAttack) beat.pops.push(missPop(target, delayMs));

  if (entry.healAmount) {
    beat.pops.push({
      target: actor,
      text: `+${entry.healAmount}${RESOURCE_SUFFIX[entry.healResourceType ?? 'hp']}`,
      tone: 'heal',
      delayMs: 0,
    });
  }
  if (entry.wasExhausted) beat.pops.push(notePop(actor, 'Exhausted'));
  if (entry.forcedActionReason === 'staggered') beat.pops.push(notePop(actor, 'Staggered'));

  return beat;
}

/** What the opponent of a single fight has announced, until its own move in the same round. */
export function warningAt(log: readonly LastCombatLogEntry[], index: number): StageWarning | undefined {
  const round = log.slice(0, index + 1).filter((entry) => entry.round === log[index].round);
  const announced = round.findIndex(({ action }) => action === 'announce');
  if (announced < 0 || round.slice(announced + 1).some(({ actor }) => actor === 'combatantB')) return undefined;
  const { actionName = 'Strong attack', announcement } = round[announced];
  return { actionLabel: actionName, ...announcement };
}

/** One round in a room: first the player's move, then the answers of all monsters. */
export function beatOfRound(log: ExpeditionRoundLog): StageBeat {
  const { playerAttacks, defences, healing, effectTicks, mobActions } = log.phases;
  const beat: StageBeat = {
    key: log.round,
    strikes: [],
    isHeroGuarding: defences.length > 0,
    pops: defences.map(({ actionLabel }) => notePop(STAGE_HERO, actionLabel)),
  };

  for (const attack of playerAttacks) {
    if (attack.entryType === 'exhausted') {
      beat.pops.push(notePop(STAGE_HERO, 'Exhausted'));
    } else if (attack.entryType !== 'defensive' && attack.targetMobId) {
      // Only a second hit has no roll.
      const delayMs = attack.hitRollValue === undefined ? SECOND_HIT_DELAY_MS : 0;
      const landsAt = delayMs + HIT_DELAY_MS;
      beat.strikes.push({ by: STAGE_HERO, delayMs });
      // A missed attack bounces on. Its damage is then that of the bounce.
      const isDirectHit = attack.hit && !attack.splashCascade;
      beat.pops.push(isDirectHit && attack.totalDamage
        ? damagePop(attack.targetMobId, attack.totalDamage, landsAt, attack.crit)
        : missPop(attack.targetMobId, landsAt));
      for (const { targetMobId, hit, totalDamage, crit } of attack.splashCascade ?? []) {
        if (targetMobId && hit && totalDamage) beat.pops.push(damagePop(targetMobId, totalDamage, landsAt, crit));
      }
    }
  }

  for (const heal of healing) {
    beat.pops.push({ target: STAGE_HERO, text: `+${heal.amountHealed}`, tone: 'heal', delayMs: 0 });
  }
  for (const tick of effectTicks) {
    beat.pops.push(damagePop(tick.targetType === 'mob' ? tick.targetId : STAGE_HERO, tick.damage, HIT_DELAY_MS));
  }

  mobActions.forEach((action, index) => {
    const delayMs = ANSWER_DELAY_MS + index * ANSWER_GAP_MS;
    const [hit] = action.targets;
    if (!hit) {
      beat.pops.push(notePop(action.mobId, action.actionLabel, delayMs));
      return;
    }
    const landsAt = delayMs + HIT_DELAY_MS;
    beat.strikes.push({ by: action.mobId, delayMs });
    if (hit.blocked) beat.pops.push(notePop(STAGE_HERO, 'Blocked', landsAt));
    else if (hit.dodged) beat.pops.push(missPop(STAGE_HERO, landsAt));
    else beat.pops.push(damagePop(STAGE_HERO, hit.damageTaken, landsAt));
  });

  return { ...beat, pops: withoutRepeatedWords(beat.pops) };
}

/** So many rounds can still have numbers rising on the stage. */
const SHOWN_ROUNDS = 2;

export function beatsOfRounds(logs: readonly ExpeditionRoundLog[]): StageBeat[] {
  return logs.slice(-SHOWN_ROUNDS).map(beatOfRound);
}
