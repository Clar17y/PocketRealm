import type {
  CombatantStats,
  ActionDefinition,
  CombatTemplateSlotData,
  BossTemplateAction,
  BossActiveEffect,
  BossTargetMode,
  ExpeditionMobState,
  GameNumbers,
} from '@pocketrealm/shared';
import { COMBAT_CONSTANTS } from '@pocketrealm/shared';
import {
  resolveParticipantActions,
  resolveSupportiveActions,
  applyResourceCosts,
  getEffectiveStatValue,
  resolvePlayerBuffActions,
} from './combatHelpers';
import {
  addDamageThreat,
  applyTaunt,
  getSingleTarget,
  tickTaunts,
  type ThreatEntry,
} from './threatSystem';
import { announceMoves } from './raidMobPhase';
import {
  rollD20 as defaultRollD20,
  rollDamage as defaultRollDamage,
  isCriticalHit as defaultIsCriticalHit,
  resolveHitCheck,
  calculateAvoidScore,
  calculateFinalDamage,
  calculateGlancingBlowDamage,
  applyDefenceReduction,
} from './damageCalculator';

// --- Input Types ---

export interface BossRoundParticipant {
  playerId: string;
  stats: CombatantStats;
  template: CombatTemplateSlotData[];
  actionDefinitions: Record<string, ActionDefinition>;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  staminaRegenPerRound: number;
  mana: number;
  maxMana: number;
  manaRegenPerRound: number;
  templateRound: number;
  activeEffects: BossActiveEffect[];
}

export interface BossState {
  hp: number;
  maxHp: number;
  stats: CombatantStats;
  template: BossTemplateAction[];
  actionDefinitions: Record<string, ActionDefinition>;
  roundNumber: number;
  activeEffects: BossActiveEffect[];
}

export interface BossRoundInput {
  boss: BossState;
  participants: BossRoundParticipant[];
  threatTable: ThreatEntry[];
  numbers: GameNumbers;
}

// --- Output Types ---

export interface BossRoundParticipantResult {
  playerId: string;
  actionId: string;
  wasExhausted: boolean;
  damageDealt: number;
  healingDone: number;
  damageTaken: number;
  damageAbsorbed: number;
  hpAfter: number;
  staminaAfter: number;
  manaAfter: number;
  templateRoundAfter: number;
  isDead: boolean;
  hit: boolean;
  isCritical: boolean;
}

export interface BossRoundResult {
  bossHpAfter: number;
  bossDefeated: boolean;
  bossActionId: string;
  bossTargetMode: BossTargetMode;
  bossTargetPlayerIds: string[];
  participantResults: BossRoundParticipantResult[];
  threatTableAfter: ThreatEntry[];
  bossActiveEffectsAfter: BossActiveEffect[];
  allPlayersDead: boolean;
}

// --- RNG Interface ---

export interface BossRoundRng {
  rollD20: () => number;
  rollHit?: () => number;
  rollDamage: (min: number, max: number) => number;
  rollCrit: (chance: number) => boolean;
}

// --- Resolver ---

export function resolveBossRound(
  input: BossRoundInput,
  rng?: BossRoundRng,
): BossRoundResult {
  const roll: Required<BossRoundRng> = {
    rollD20: defaultRollD20,
    rollHit: Math.random,
    rollDamage: defaultRollDamage,
    rollCrit: defaultIsCriticalHit,
    ...rng,
  };

  let bossHp = input.boss.hp;
  const bossStats = input.boss.stats;

  // Mutable copies of participant state
  const pState = input.participants.map(p => ({
    playerId: p.playerId,
    hp: p.hp,
    stamina: p.stamina,
    mana: p.mana,
    templateRound: p.templateRound,
    damageDealt: 0,
    healingDone: 0,
    damageTaken: 0,
    damageAbsorbed: 0,
    actionId: 'defend',
    wasExhausted: false,
    hit: false,
    isCritical: false,
    actionDef: null as ActionDefinition | null,
  }));

  // --- Step 1: Pick actions for all participants ---
  const boss: ExpeditionMobState = {
    ...input.boss,
    id: 'boss',
    mobTemplateId: 'boss',
    name: 'Boss',
    prefix: null,
    actionTemplate: input.boss.template,
  };
  const aggroHolderId = getSingleTarget(
    input.threatTable,
    new Set(input.participants.filter(p => p.hp > 0).map(p => p.playerId)),
  );
  resolveParticipantActions(input.participants, pState, input.participants.map(p => ({
    enemies: [boss],
    announcements: announceMoves([boss], input.boss.roundNumber, p, p.playerId === aggroHolderId),
  })));

  // Pick boss action
  const bossActionIndex = (input.boss.roundNumber - 1) % input.boss.template.length;
  const bossTemplateAction = input.boss.template[bossActionIndex];
  const bossActionDef = input.boss.actionDefinitions[bossTemplateAction.actionId];
  const bossActionId = bossTemplateAction.actionId;
  const bossTargetMode = bossTemplateAction.targetMode;

  // --- Step 2: Resource costs already checked by resolveAction fallback ---

  // --- Step 3: Apply Taunt ---
  for (let i = 0; i < input.participants.length; i++) {
    const s = pState[i];
    if (s.actionDef?.tauntDuration && s.actionDef.tauntDuration > 0) {
      applyTaunt(input.threatTable, s.playerId, s.actionDef.tauntDuration);
    }
  }

  // --- Step 4: Record defensive stances ---
  const defStances = new Map<string, {
    avoidsPhysical: boolean;
    resistsMagic: boolean;
    damageReductionPercent: number;
  }>();
  for (let i = 0; i < pState.length; i++) {
    const s = pState[i];
    const def = s.actionDef;
    defStances.set(s.playerId, {
      avoidsPhysical: def?.avoidsPhysical ?? false,
      resistsMagic: def?.resistsMagic ?? false,
      damageReductionPercent: def?.damageReductionPercent ?? 0,
    });
  }

  // --- Step 5: Offensive actions resolve against boss ---
  for (let i = 0; i < input.participants.length; i++) {
    const p = input.participants[i];
    const s = pState[i];
    const def = s.actionDef;
    if (!def || def.category !== 'offensive' || (def.damageMultiplier ?? 0) <= 0) continue;

    const attackRoll = roll.rollD20();
    const hitScore = p.stats.accuracy + (def.accuracyModifier ?? 0);
    const avoidScore = calculateAvoidScore(bossStats);
    const hits = attackRoll === 20
      ? true
      : attackRoll === 1
        ? false
        : resolveHitCheck({
          combatMode: 'pve_boss',
          hitScore,
          avoidScore,
          hitRollValue: roll.rollHit?.(),
        }).didHit;

    if (!hits) {
      s.hit = false;
      continue;
    }

    const effectiveDefence = (def.damageType === 'magic' || p.stats.damageType === 'magic')
      ? bossStats.magicDefence
      : bossStats.defence;

    const landHit = () => {
      const rawDmg = roll.rollDamage(p.stats.damageMin, p.stats.damageMax);
      const scaledDmg = Math.floor(rawDmg * (def.damageMultiplier ?? 1.0));
      const crit = roll.rollCrit(p.stats.critChance ?? 0);
      if (crit) s.isCritical = true;
      s.damageDealt += calculateFinalDamage(scaledDmg, effectiveDefence, crit, p.stats.critDamage ?? 0).damage;
    };

    s.hit = true;
    landHit();
    // Speed: a second hit without a hit roll or a cost
    const doubleHitChance = p.stats.doubleHitChance ?? 0;
    if (doubleHitChance > 0 && roll.rollHit() < doubleHitChance) landHit();

    bossHp -= s.damageDealt;
    addDamageThreat(input.threatTable, s.playerId, s.damageDealt);
  }

  const bossDefeated = bossHp <= 0;
  bossHp = Math.max(0, bossHp);

  // --- Step 6: Supportive actions ---
  resolveSupportiveActions(input.participants, pState, input.threatTable);

  // --- Step 6b: Player buff actions (self-buff + group rally) ---
  // Push onto input.participants so the boss attack phase can read them via getEffectiveStatValue.
  // Boss resolver has no effect assembly phase — the service layer reads these back from input.
  for (const { participantIndex, effect } of resolvePlayerBuffActions(pState)) {
    const p = input.participants[participantIndex];
    if (!p) continue;
    p.activeEffects = p.activeEffects ?? [];
    p.activeEffects.push(effect);
  }

  // --- Step 7: Boss action resolves against target(s) ---
  const bossTargetPlayerIds: string[] = [];

  if (!bossDefeated && bossActionDef) {
    // Refresh alive set after supportive phase
    const aliveAfterSupport = new Set(pState.filter(s => s.hp > 0).map(s => s.playerId));

    if (bossActionDef.category === 'offensive' || bossActionDef.actionType === 'debuff_spell') {
      let targets: string[] = [];
      const currentAggroHolder = getSingleTarget(input.threatTable, aliveAfterSupport);

      if (bossTargetMode === 'single_target') {
        if (currentAggroHolder) targets = [currentAggroHolder];
      } else {
        targets = Array.from(aliveAfterSupport);
      }

      const bossIsMagic = bossActionDef.damageType === 'magic';
      const bossIsPhysical = !bossIsMagic;

      for (const targetId of targets) {
        bossTargetPlayerIds.push(targetId);
        const targetState = pState.find(ps => ps.playerId === targetId);
        const targetParticipant = input.participants.find(pp => pp.playerId === targetId);
        if (!targetState || !targetParticipant) continue;

        const stance = defStances.get(targetId);

        if (stance?.avoidsPhysical && bossIsPhysical) {
          continue;
        }
        if (stance?.resistsMagic && bossIsMagic) {
          continue;
        }

        const isDodged = input.numbers['WORLD_EVENT_CONSTANTS.BOSS_ATTACKS_CAN_MISS'] === 1 && !resolveHitCheck({
          combatMode: 'pve_boss',
          hitScore: bossStats.accuracy + (bossActionDef.accuracyModifier ?? 0),
          avoidScore: calculateAvoidScore(targetParticipant.stats),
          hitRollValue: roll.rollHit(),
        }).didHit;
        if (isDodged && !bossActionDef.alwaysHits) {
          continue;
        }

        const bossDmgRaw = roll.rollDamage(bossStats.damageMin, bossStats.damageMax);
        const scaledBossDmg = Math.floor(bossDmgRaw * (bossActionDef.damageMultiplier ?? 1.0));
        const effectivePlayerDefence = bossIsMagic
          ? getEffectiveStatValue(targetParticipant.stats.magicDefence, targetParticipant.activeEffects ?? [], 'magicDefence')
          : getEffectiveStatValue(targetParticipant.stats.defence, targetParticipant.activeEffects ?? [], 'defence');

        let damage = applyDefenceReduction(scaledBossDmg, effectivePlayerDefence);

        if (stance?.damageReductionPercent && stance.damageReductionPercent > 0) {
          damage = Math.floor(damage * (1 - stance.damageReductionPercent));
          damage = Math.max(COMBAT_CONSTANTS.MIN_DAMAGE, damage);
        }

        if (isDodged) damage = calculateGlancingBlowDamage(damage, input.numbers);

        targetState.damageTaken += damage;
        targetState.hp = Math.max(0, targetState.hp - damage);

        if (targetId === currentAggroHolder) {
          targetState.damageAbsorbed += damage;
        }
      }
    }

    // Boss heal_self
    if (bossActionDef.actionType === 'heal_self') {
      const healAmount = Math.floor((bossActionDef.healPercent ?? 0) * input.boss.maxHp) + (bossActionDef.healFlat ?? 0);
      bossHp = Math.min(input.boss.maxHp, bossHp + healAmount);
    }
  }

  // --- Step 8: End-of-round ---

  // Deduct resource costs and apply regen
  applyResourceCosts(input.participants, pState);

  // Tick taunt durations
  tickTaunts(input.threatTable);

  // Death checks
  const allPlayersDead = pState.every(s => s.hp <= 0);

  // Build active effects (pass through for now — effect system expansion in future)
  const bossActiveEffectsAfter = [...input.boss.activeEffects];

  // --- Build results ---
  const participantResults: BossRoundParticipantResult[] = pState.map(s => ({
    playerId: s.playerId,
    actionId: s.actionId,
    wasExhausted: s.wasExhausted,
    damageDealt: s.damageDealt,
    healingDone: s.healingDone,
    damageTaken: s.damageTaken,
    damageAbsorbed: s.damageAbsorbed,
    hpAfter: Math.max(0, s.hp),
    staminaAfter: Math.max(0, s.stamina),
    manaAfter: Math.max(0, s.mana),
    templateRoundAfter: s.templateRound,
    isDead: s.hp <= 0,
    hit: s.hit,
    isCritical: s.isCritical,
  }));

  return {
    bossHpAfter: bossHp,
    bossDefeated,
    bossActionId,
    bossTargetMode,
    bossTargetPlayerIds,
    participantResults,
    threatTableAfter: input.threatTable,
    bossActiveEffectsAfter,
    allPlayersDead,
  };
}
