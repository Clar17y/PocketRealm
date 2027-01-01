import { Router } from 'express';
import { z } from 'zod';
import { COMBAT_ACTION_CONSTANTS } from '@pocketrealm/shared';
import { authenticate } from '../middleware/auth';
import {
  createTemplate,
  getTemplates,
  getActiveTemplate,
  setActiveTemplate,
  updateTemplate,
  deleteTemplate,
} from '../services/combatTemplateService';
import { getUnlockedActions } from '../services/skillPointService';
import { asyncHandler } from '../utils/asyncHandler';

export const templatesRouter = Router();

templatesRouter.use(authenticate);

const BUFF_CONDITIONS = ['has_buff', 'has_debuff', 'no_buff', 'no_debuff'] as const;
const SLOT_CONDITIONS = ['resource_below', 'resource_above', ...BUFF_CONDITIONS, 'any_debuff', 'any_magic_dot'] as const;
const ENEMY_CONDITIONS = ['physical_announced', 'magic_announced', 'enemies_at_least', 'target_hp_below'] as const;

const includes = (types: readonly string[], type: string) => types.includes(type);

function conditionSchema<Type extends string>(types: readonly Type[]) {
  return z.object({
    type: z.enum(types),
    resource: z.enum(['hp', 'stamina', 'mana']).optional(),
    threshold: z.number().int().min(0).max(100).optional(),
    effectName: z.string().min(1).optional(),
  }).refine(({ type, resource, threshold }) => {
    if (type === 'resource_below' || type === 'resource_above') {
      return resource !== undefined && threshold !== undefined;
    }
    return true;
  }, { message: 'resource and threshold are required for resource conditions' }).refine(({ type, effectName }) => (
    !includes(BUFF_CONDITIONS, type) || effectName !== undefined
  ), { message: 'effectName is required for buff/debuff conditions' }).refine(({ type, threshold }) => (
    !includes(ENEMY_CONDITIONS, type) || threshold !== undefined
  ), { message: 'threshold is required for conditions about the enemies' });
}

const aimSchema = z.enum(['weakest', 'strongest', 'announcing']).optional();

const slotSchema = z.object({
  sortOrder: z.number().int().min(0),
  actionId: z.string().min(1),
  condition: conditionSchema(SLOT_CONDITIONS).optional(),
  thenActionId: z.string().min(1).optional(),
  aim: aimSchema,
}).refine(data => {
  if (data.condition && !data.thenActionId) return false;
  if (!data.condition && data.thenActionId) return false;
  return true;
}, { message: 'condition and thenActionId must both be present or both absent' });

const slotsSchema = z.array(slotSchema).min(1);

const reactionsSchema = z.array(z.object({
  actionId: z.string().min(1),
  condition: conditionSchema([...SLOT_CONDITIONS, ...ENEMY_CONDITIONS]),
  aim: aimSchema,
})).max(COMBAT_ACTION_CONSTANTS.MAX_REACTIONS);

const createSchema = z.object({
  name: z.string().min(1).max(64),
  slots: slotsSchema,
  reactions: reactionsSchema.optional(),
});

const updateSchema = z.object({
  name: z.string().min(1).max(64).optional(),
  slots: slotsSchema.optional(),
  reactions: reactionsSchema.optional(),
});

/** GET /api/v1/templates — List all player templates */
templatesRouter.get('/', asyncHandler(async (req, res) => {
  const playerId = req.player!.playerId;
  const templates = await getTemplates(playerId);
  res.json({ templates });
}));

/** POST /api/v1/templates — Create a new template */
templatesRouter.post('/', asyncHandler(async (req, res) => {
  const playerId = req.player!.playerId;
  const body = createSchema.parse(req.body);
  const unlockedActions = await getUnlockedActions(playerId);
  const template = await createTemplate(playerId, body.name, body.slots, unlockedActions, body.reactions);
  res.status(201).json(template);
}));

/** GET /api/v1/templates/active — Get active template */
templatesRouter.get('/active', asyncHandler(async (req, res) => {
  const playerId = req.player!.playerId;
  const template = await getActiveTemplate(playerId);
  res.json({
    slots: template.filter(({ isReaction }) => !isReaction),
    reactions: template.filter(({ isReaction }) => isReaction),
  });
}));

/** PATCH /api/v1/templates/:id — Update a template */
templatesRouter.patch('/:id', asyncHandler(async (req, res) => {
  const playerId = req.player!.playerId;
  const { id } = req.params;
  const body = updateSchema.parse(req.body);
  const unlockedActions = await getUnlockedActions(playerId);
  const template = await updateTemplate(playerId, id, body.name, body.slots, unlockedActions, body.reactions);
  res.json(template);
}));

/** DELETE /api/v1/templates/:id — Delete a template */
templatesRouter.delete('/:id', asyncHandler(async (req, res) => {
  const playerId = req.player!.playerId;
  const { id } = req.params;
  await deleteTemplate(playerId, id);
  res.json({ success: true });
}));

/** POST /api/v1/templates/:id/activate — Set as active template */
templatesRouter.post('/:id/activate', asyncHandler(async (req, res) => {
  const playerId = req.player!.playerId;
  const { id } = req.params;
  await setActiveTemplate(playerId, id);
  res.json({ success: true });
}));
