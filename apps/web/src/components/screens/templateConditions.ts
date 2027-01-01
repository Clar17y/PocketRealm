import { BASE_ACTION_DEFINITIONS } from '@pocketrealm/shared/constants/combatActionDefinitions';
import type {
  Aim, CombatTemplateSlotData, ConditionResourceType, ReactionConditionType, SlotCondition,
} from '@pocketrealm/shared';
import { formatNumber } from '@/lib/format';

export type Condition = SlotCondition<ReactionConditionType>;

/** A step or a reaction while it is edited. */
export type EditorSlot = Pick<CombatTemplateSlotData, 'actionId' | 'condition' | 'thenActionId' | 'aim'>;

interface ConditionOption {
  label: string;
  type: ReactionConditionType;
  resource?: ConditionResourceType;
  /** The number that belongs to the condition: with what it starts, its limits and what it counts. */
  threshold?: { start: number; min: number; max: number; unit: string };
  effects?: 'buffs' | 'debuffs';
}

const HALF = { start: 50, min: 0, max: 100, unit: '%' };
/** Counter and Ward cost a turn of attacking. In simulated camps they won the most rooms from 10 to 20%. */
const ANNOUNCED_DAMAGE = { start: 15, min: 0, max: 100, unit: '% of max HP or more' };

/** What a step can ask about: the player. */
export const STEP_CONDITIONS: Record<string, ConditionOption> = {
  hp_below: { label: 'HP below', type: 'resource_below', resource: 'hp', threshold: HALF },
  hp_above: { label: 'HP above', type: 'resource_above', resource: 'hp', threshold: HALF },
  stamina_below: { label: 'Stamina below', type: 'resource_below', resource: 'stamina', threshold: HALF },
  stamina_above: { label: 'Stamina above', type: 'resource_above', resource: 'stamina', threshold: HALF },
  mana_below: { label: 'Mana below', type: 'resource_below', resource: 'mana', threshold: HALF },
  mana_above: { label: 'Mana above', type: 'resource_above', resource: 'mana', threshold: HALF },
  has_buff: { label: 'Buff is active', type: 'has_buff', effects: 'buffs' },
  has_debuff: { label: 'Debuff is affecting you', type: 'has_debuff', effects: 'debuffs' },
  no_buff: { label: 'Buff is not active', type: 'no_buff', effects: 'buffs' },
  no_debuff: { label: 'Debuff is not affecting you', type: 'no_debuff', effects: 'debuffs' },
  any_debuff: { label: 'Any cleansable debuff', type: 'any_debuff' },
  any_magic_dot: { label: 'Any magical DoT', type: 'any_magic_dot' },
};

/** A reaction can ask about the enemies, too. */
export const REACTION_CONDITIONS: Record<string, ConditionOption> = {
  physical_announced: { label: 'Physical attack announced', type: 'physical_announced', threshold: ANNOUNCED_DAMAGE },
  magic_announced: { label: 'Magic attack announced', type: 'magic_announced', threshold: ANNOUNCED_DAMAGE },
  enemies_at_least: {
    label: 'Number of enemies', type: 'enemies_at_least', threshold: { start: 3, min: 1, max: 10, unit: 'or more' },
  },
  target_hp_below: { label: 'HP of the target below', type: 'target_hp_below', threshold: { ...HALF, start: 30 } },
  ...STEP_CONDITIONS,
};

export function conditionKey({ type, resource }: Condition): string {
  return resource ? `${resource}_${type === 'resource_below' ? 'below' : 'above'}` : type;
}

/** The condition after the player picked another one. What they typed stays if it still has the same meaning. */
export function toCondition(key: string, previous?: Condition): Condition {
  const { type, resource, threshold, effects } = REACTION_CONDITIONS[key];
  const before = previous && REACTION_CONDITIONS[conditionKey(previous)];
  return {
    type,
    ...(resource && { resource }),
    ...(threshold && { threshold: before?.threshold === threshold ? previous?.threshold : threshold.start }),
    ...(effects && { effectName: before?.effects === effects ? previous?.effectName : '' }),
  };
}

export function conditionSummary({ type, resource, threshold, effectName }: Condition): string {
  const number = formatNumber(threshold ?? 0);
  switch (type) {
    case 'resource_below': return `${resource?.toUpperCase()} below ${number}%`;
    case 'resource_above': return `${resource?.toUpperCase()} above ${number}%`;
    case 'has_buff': return `${effectName || 'Buff'} is active`;
    case 'has_debuff': return `${effectName || 'Debuff'} is affecting you`;
    case 'no_buff': return `${effectName || 'Buff'} is not active`;
    case 'no_debuff': return `${effectName || 'Debuff'} is not affecting you`;
    case 'any_debuff': return 'Any cleansable debuff is affecting you';
    case 'any_magic_dot': return 'Any magical DoT is affecting you';
    case 'physical_announced': return `Physical attack announced, ${number}% of max HP or more`;
    case 'magic_announced': return `Magic attack announced, ${number}% of max HP or more`;
    case 'enemies_at_least': return `${number} or more enemies`;
    case 'target_hp_below': return `HP of the target below ${number}%`;
  }
}

/** When somebody most likely wants to do this at once. */
export function suggestCondition(actionId: string): Condition {
  const { actionType, targetMode, potionType } = BASE_ACTION_DEFINITIONS[actionId];
  if (actionType === 'counter') return toCondition('physical_announced');
  if (actionType === 'ward') return toCondition('magic_announced');
  if (targetMode === 'aoe') return toCondition('enemies_at_least');
  if (potionType === 'stamina' || potionType === 'mana') return toCondition(`${potionType}_below`);
  if (potionType === 'cleanse') return toCondition('any_debuff');
  return toCondition('hp_below');
}

export const AIM_LABELS: Record<Aim, string> = {
  weakest: 'The one with the least HP',
  strongest: 'The one that hits hardest',
  announcing: 'The one that announced an attack',
};

/** Only an attack on a single enemy has to choose one. */
export function needsTarget({ actionId, thenActionId, condition }: EditorSlot): boolean {
  return condition?.type === 'target_hp_below' || [actionId, thenActionId].some((id) => {
    const action = id && BASE_ACTION_DEFINITIONS[id];
    return action && action.targetMode !== 'aoe' && (action.category === 'offensive' || action.effect?.isDebuff);
  });
}
