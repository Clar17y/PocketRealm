import { z } from 'zod';
import { ALL_SKILLS, type SkillType, type WorldEventEffectType } from '@pocketrealm/shared';

/** Without the drop rate, because no server applies it. */
const EFFECT_TYPES = [
  'spawn_rate_up', 'spawn_rate_down', 'damage_up', 'damage_down', 'hp_up', 'hp_down', 'yield_up', 'yield_down',
] as const satisfies readonly WorldEventEffectType[];

const amount = z.number().int().positive();

const effectSchema = z.strictObject({
  title: z.string().min(1).max(128),
  type: z.enum(EFFECT_TYPES),
  value: z.number().positive().max(1),
  family: z.string().optional(),
  resource: z.string().optional(),
  hours: z.number().positive(),
});

const outcomeSchema = z.strictObject({
  chance: amount,
  text: z.string().min(1),
  gold: amount.optional(),
  turns: amount.optional(),
  health: z.number().min(-1).max(1).optional(),
  cache: z.literal(true).optional(),
  camp: z.string().optional(),
  effect: effectSchema.optional(),
});

const optionSchema = z.strictObject({
  key: z.string().min(1).max(32),
  label: z.string().min(1),
  cost: z.strictObject({ gold: amount.optional(), turns: amount.optional() }).optional(),
  needs: z.strictObject({ skill: z.enum(ALL_SKILLS as [SkillType, ...SkillType[]]), level: amount }).optional(),
  later: z.literal(true).optional(),
  outcomes: z.array(outcomeSchema).refine(
    (outcomes) => outcomes.reduce((sum, { chance }) => sum + chance, 0) === 100,
    'The chances have to add up to 100',
  ),
});

/**
 * A row of `road_scenes`. It is strict, so that a server never shows a scene with something in it that it can't do yet.
 */
export const roadSceneSchema = z.object({
  key: z.string(),
  title: z.string(),
  text: z.string(),
  place: z.enum(['explore', 'travel']).nullable(),
  zones: z.array(z.string()),
  afterScene: z.string().nullable(),
  afterOption: z.string().nullable(),
  options: z.array(optionSchema).min(2).refine(
    (options) => options.some(({ cost, needs }) => !cost && !needs),
    'One option has to be open to everybody, because the scene waits for a choice',
  ),
}).transform(({ afterScene, afterOption, ...scene }) => ({
  ...scene,
  after: afterScene && afterOption ? { scene: afterScene, option: afterOption } : null,
}));

export type StoredRoadScene = z.infer<typeof roadSceneSchema>;
