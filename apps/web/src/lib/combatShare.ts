import type { ExpeditionRoundLog, PlayerRoundActionEntry } from '@pocketrealm/shared';

export interface ShareCombatLogEntry {
  round: number;
  actor: 'combatantA' | 'combatantB';
  actorName?: string;
  action?: string;
  actionName?: string;
  roll?: number;
  damage?: number;
  evaded?: boolean;
  hitChance?: number;
  hitRollValue?: number;
  attackerHitScore?: number;
  defenderAvoidScore?: number;
  combatantAHpAfter?: number;
  combatantBHpAfter?: number;
}

export interface ShareCombatRewards {
  xp: number;
  skillXpGrants?: Array<{
    skillType: string;
    xpAfterEfficiency: number;
  }>;
  loot: Array<{ itemTemplateId: string; quantity: number; itemName?: string | null }>;
}

export interface CombatShareInput {
  outcome: string;
  log: ShareCombatLogEntry[];
  rewards: ShareCombatRewards;
  playerMaxHp?: number;
  mobMaxHp?: number;
  mobName?: string;
  zoneName?: string;
  createdAt?: string;
}

export interface EncounterSiteShareInput {
  outcome: string;
  rounds: unknown[];
  rewards?: {
    xp?: number;
    skillXpGrants?: Array<{
      skillType: string;
      xpAfterEfficiency: number;
    }>;
    loot?: Array<{ itemTemplateId: string; quantity: number; itemName?: string | null }>;
  } | null;
  siteName?: string | null;
  zoneName?: string | null;
  room?: number | null;
  totalRooms?: number | null;
  /** In the Endless Dungeon, in place of the room */
  floor?: number | null;
  createdAt?: string;
  chestReward?: unknown;
}

function hpWithMax(current: number | undefined, max: number | undefined): string {
  if (current === undefined) return '-';
  if (max === undefined) return `${current}`;
  return `${current}/${max}`;
}

export function resolvePlayerMaxHp(log: ShareCombatLogEntry[], explicit?: number): number | undefined {
  if (typeof explicit === 'number' && explicit > 0) return explicit;
  const values = log.map((entry) => entry.combatantAHpAfter).filter((v): v is number => typeof v === 'number');
  if (values.length === 0) return undefined;
  return Math.max(...values);
}

export function resolveMobMaxHp(log: ShareCombatLogEntry[], explicit?: number): number | undefined {
  if (typeof explicit === 'number' && explicit > 0) return explicit;
  const values = log.map((entry) => entry.combatantBHpAfter).filter((v): v is number => typeof v === 'number');
  if (values.length === 0) return undefined;
  return Math.max(...values);
}

export function formatCombatShareText(input: CombatShareInput): string {
  const log = input.log ?? [];
  const playerMaxHp = resolvePlayerMaxHp(log, input.playerMaxHp);
  const mobMaxHp = resolveMobMaxHp(log, input.mobMaxHp);

  const lines: string[] = [];
  lines.push('PocketRealm Combat Log');
  lines.push(`Outcome: ${input.outcome}`);
  if (input.mobName) lines.push(`Mob: ${input.mobName}`);
  if (input.zoneName) lines.push(`Zone: ${input.zoneName}`);
  if (input.createdAt) lines.push(`Time: ${input.createdAt}`);
  lines.push('');
  lines.push('Rounds');

  for (const entry of log) {
    const actor = entry.actor === 'combatantA' ? (entry.actorName ?? 'You') : (entry.actorName ?? 'Mob');
    if (entry.action === 'announce') {
      lines.push(`R${entry.round} ${actor} prepares ${entry.actionName}`);
      continue;
    }
    const dmg = entry.damage !== undefined ? ` ${entry.damage} dmg` : '';
    const isExplicitMiss = (
      entry.hitChance !== undefined &&
      entry.hitRollValue !== undefined &&
      entry.attackerHitScore !== undefined &&
      entry.defenderAvoidScore !== undefined &&
      entry.damage === undefined &&
      entry.hitRollValue >= entry.hitChance
    );
    const status = entry.evaded ? ' Dodged' : (isExplicitMiss ? ' Miss' : '');
    lines.push(
      `R${entry.round} ${actor}${dmg}${status} | You ${hpWithMax(entry.combatantAHpAfter, playerMaxHp)} | Mob ${hpWithMax(entry.combatantBHpAfter, mobMaxHp)}`
    );
  }

  lines.push('');
  lines.push('Rewards');
  lines.push(`XP: ${input.rewards.xp}`);

  for (const grant of input.rewards.skillXpGrants ?? []) {
    lines.push(`${grant.skillType}: +${grant.xpAfterEfficiency} XP`);
  }

  if (input.rewards.loot.length > 0) {
    lines.push('Loot:');
    for (const drop of input.rewards.loot) {
      const name = drop.itemName?.trim() || drop.itemTemplateId;
      lines.push(`- ${name}${drop.quantity > 1 ? ` x${drop.quantity}` : ''}`);
    }
  }

  return lines.join('\n');
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isExpeditionRoundLog(value: unknown): value is ExpeditionRoundLog {
  return isObject(value) && isObject(value.phases);
}

function extractRoundLog(value: unknown): ExpeditionRoundLog | null {
  if (isExpeditionRoundLog(value)) return value;
  if (isObject(value) && isExpeditionRoundLog(value.log)) return value.log;
  return null;
}

function readString(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === 'string' && value.trim() ? value : undefined;
}

function readQuantity(record: Record<string, unknown>): number | undefined {
  const value = record.quantity;
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function formatChestRewardLines(chestReward: unknown): string[] {
  if (!isObject(chestReward)) return [];

  const rarity = readString(chestReward, 'rarity') ?? readString(chestReward, 'chestRarity');
  const dropsSource = Array.isArray(chestReward.materials)
    ? chestReward.materials
    : Array.isArray(chestReward.loot)
      ? chestReward.loot
      : [];
  const recipe = isObject(chestReward.recipe)
    ? readString(chestReward.recipe, 'name')
    : isObject(chestReward.recipeUnlocked)
      ? readString(chestReward.recipeUnlocked, 'recipeName')
      : undefined;
  const lines: string[] = [];

  if (rarity) {
    lines.push(`${capitalize(rarity)} Chest`);
  } else if (dropsSource.length > 0 || recipe) {
    lines.push('Chest Reward');
  }

  for (const drop of dropsSource) {
    if (!isObject(drop)) continue;
    const templateId = readString(drop, 'itemTemplateId');
    const quantity = readQuantity(drop);
    if (!templateId || quantity === undefined) continue;

    const name = readString(drop, 'itemName') ?? readString(drop, 'name') ?? templateId;
    lines.push(`- ${name}${quantity > 1 ? ` x${quantity}` : ''}`);
  }

  if (recipe) {
    lines.push(`Recipe: ${recipe}`);
  }

  return lines;
}

function formatPlayerRoundAction(round: number, attack: PlayerRoundActionEntry): string[] {
  if (attack.entryType === 'exhausted') {
    return [`R${round} ${attack.username}: ${attack.intendedActionLabel} -> ${attack.fallbackActionLabel} (exhausted)`];
  }

  if (attack.entryType === 'defensive') {
    return [`R${round} ${attack.username}: ${attack.actionLabel}`];
  }

  const target = attack.targetMobName ? ` -> ${attack.targetMobName}` : '';
  const outcome = attack.hit
    ? `${attack.crit ? 'CRIT' : 'HIT'}${attack.totalDamage !== undefined ? ` ${attack.totalDamage} dmg` : ''}`
    : 'MISS';
  const roll = attack.damageRoll !== undefined ? ` (roll ${attack.damageRoll} raw)` : '';
  const lines = [`R${round} ${attack.username}${target}: ${outcome}${roll}`];

  for (const [index, cascade] of (attack.splashCascade ?? []).entries()) {
    const cascadeOutcome = cascade.hit
      ? `${cascade.crit ? 'CRIT' : 'HIT'}${cascade.totalDamage !== undefined ? ` ${cascade.totalDamage} dmg` : ''}`
      : 'MISS';
    const cascadeRoll = cascade.damageRoll !== undefined ? ` (roll ${cascade.damageRoll} raw)` : '';
    lines.push(`R${round} Splash ${index + 1} -> ${cascade.targetMobName}: ${cascadeOutcome}${cascadeRoll}`);
  }

  return lines;
}

export function formatEncounterSiteShareText(input: EncounterSiteShareInput): string {
  const roundLogs = input.rounds.map(extractRoundLog).filter((log): log is ExpeditionRoundLog => log !== null);

  const lines: string[] = [];
  lines.push('PocketRealm Encounter Site Combat Log');
  lines.push(`Outcome: ${input.outcome}`);
  if (input.siteName) lines.push(`Site: ${input.siteName}`);
  if (input.zoneName) lines.push(`Zone: ${input.zoneName}`);
  if (input.room !== undefined && input.room !== null) {
    lines.push(input.totalRooms ? `Room: ${input.room}/${input.totalRooms}` : `Room: ${input.room}`);
  }
  if (input.floor) lines.push(`Floor: ${input.floor}`);
  if (input.createdAt) lines.push(`Time: ${input.createdAt}`);
  lines.push('');
  lines.push('Rounds');

  for (const log of roundLogs) {
    for (const attack of log.phases.playerAttacks) {
      lines.push(...formatPlayerRoundAction(log.round, attack));
    }

    for (const defence of log.phases.defences) {
      lines.push(`R${log.round} ${defence.username}: ${defence.actionLabel}`);
    }

    for (const mobAction of log.phases.mobActions) {
      if (mobAction.targets.length === 0) lines.push(`R${log.round} ${mobAction.mobName}: ${mobAction.actionLabel}`);
      for (const target of mobAction.targets) {
        const outcome = target.blocked
          ? 'BLOCKED'
          : target.dodged
            ? 'DODGED'
            : `${target.glanced ? 'GLANCED ' : ''}${target.damageTaken} dmg${target.knockedOut ? ' KO' : ''}`;
        const roll = target.damageRoll !== undefined ? ` (roll ${target.damageRoll} raw)` : '';
        lines.push(`R${log.round} ${mobAction.mobName} -> ${target.username}: ${outcome}${roll}`);
      }
    }

    for (const healing of log.phases.healing) {
      lines.push(`R${log.round} ${healing.username} -> ${healing.targetUsername}: +${healing.amountHealed} HP`);
    }

    for (const tick of log.phases.effectTicks) {
      lines.push(`R${log.round} ${tick.targetName}: ${tick.damage} ${tick.damageType} damage from ${tick.effectName}`);
    }
  }

  lines.push('');
  lines.push('Rewards');
  lines.push(`XP: ${input.rewards?.xp ?? 0}`);

  for (const grant of input.rewards?.skillXpGrants ?? []) {
    lines.push(`${grant.skillType}: +${grant.xpAfterEfficiency} XP`);
  }

  const loot = input.rewards?.loot ?? [];
  if (loot.length > 0) {
    lines.push('Loot:');
    for (const drop of loot) {
      const name = drop.itemName?.trim() || drop.itemTemplateId;
      lines.push(`- ${name}${drop.quantity > 1 ? ` x${drop.quantity}` : ''}`);
    }
  }

  lines.push(...formatChestRewardLines(input.chestReward));

  return lines.join('\n');
}
