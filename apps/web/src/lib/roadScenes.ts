import type {
  RoadSceneEffect,
  RoadSceneOption,
  RoadSceneOutcome,
  RoadSceneResult,
  WorldEventEffectType,
} from '@pocketrealm/shared';
import { formatPercent, titleCaseFromSnake } from './format';
import { inflateCost } from './taxCalc';

/** What a player has to pay and needs for an option. */
export interface RoadSceneWallet {
  gold: number;
  turns: number;
  skills: Array<{ skillType: string; level: number }>;
  guildTaxRate: number;
}

export function describeEffect(effect: RoadSceneEffect, zoneName: string): string {
  const share = formatPercent(effect.value);
  const monsters = effect.family ?? 'monsters';
  const resource = effect.resource ? `${titleCaseFromSnake(effect.resource)} when gathering` : 'from gathering';
  const changes: Record<WorldEventEffectType, string> = {
    spawn_rate_up: `${share} more ${monsters}`,
    spawn_rate_down: `${share} fewer ${monsters}`,
    damage_up: `${monsters} deal ${share} more damage`,
    damage_down: `${monsters} deal ${share} less damage`,
    hp_up: `${monsters} have ${share} more health`,
    hp_down: `${monsters} have ${share} less health`,
    drop_rate_up: `${share} more drops`,
    drop_rate_down: `${share} fewer drops`,
    yield_up: `${share} more ${resource}`,
    yield_down: `${share} less ${resource}`,
  };
  return `${changes[effect.type]} in ${zoneName} for ${effect.hours} hours, only for you`;
}

/** Everything that an outcome brings, before the player chooses. Empty if nothing happens. */
export function describeOutcome(outcome: RoadSceneOutcome, zoneName: string): string[] {
  const { gold, turns, health = 0, cache, camp, effect } = outcome;
  return [
    gold && `+${gold.toLocaleString()} gold`,
    turns && `+${turns.toLocaleString()} turns`,
    health > 0 && `${health < 1 ? formatPercent(health) : 'all'} of your health back`,
    health < 0 && `you lose ${formatPercent(-health)} of your health`,
    cache && 'the loot of a hidden cache',
    camp && `you find a camp of ${camp}`,
    effect && describeEffect(effect, zoneName),
  ].filter((part): part is string => Boolean(part));
}

/** The price with the guild tax, null if the option is free. */
export function describeCost({ cost }: RoadSceneOption, guildTaxRate: number): string | null {
  const parts = [
    cost?.turns && `${inflateCost(cost.turns, guildTaxRate).toLocaleString()} turns`,
    cost?.gold && `${cost.gold.toLocaleString()} gold`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' and ') : null;
}

/** Why the player can't choose an option, null if they can. */
export function missingForOption({ cost, needs }: RoadSceneOption, wallet: RoadSceneWallet): string | null {
  const level = wallet.skills.find((skill) => skill.skillType === needs?.skill)?.level ?? 1;
  if (needs && level < needs.level) return `your level is ${level}`;
  if (inflateCost(cost?.turns ?? 0, wallet.guildTaxRate) > wallet.turns) return 'not enough turns';
  if ((cost?.gold ?? 0) > wallet.gold) return 'not enough gold';
  return null;
}

/** What the choice brought, for the end of the scene. */
export function describeResult(result: RoadSceneResult, option: RoadSceneOption, zoneName: string): string[] {
  const { gold, turnsWon, health, cache, camp, effect } = result;
  const chosen = effect && option.outcomes.find((outcome) => outcome.effect?.title === effect.title)?.effect;
  return [
    gold > 0 && `+${gold.toLocaleString()} gold`,
    turnsWon > 0 && `+${turnsWon.toLocaleString()} turns`,
    health !== 0 && `${health > 0 ? '+' : ''}${health.toLocaleString()} health`,
    ...(cache?.materials ?? []).map(({ quantity, name }) => `${quantity}x ${name}`),
    cache?.soulboundItem && `${titleCaseFromSnake(cache.soulboundItem.rarity)} ${cache.soulboundItem.name}`,
    camp && `${camp.siteName} found, ${camp.totalMobs} monsters. You can attack it from the Combat screen`,
    chosen && describeEffect(chosen, zoneName),
  ].filter((part): part is string => Boolean(part));
}
