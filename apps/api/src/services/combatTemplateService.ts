import { randomUUID } from 'crypto';
import { ALWAYS_AVAILABLE_ACTION_IDS, BASE_ACTION_DEFINITIONS } from '@pocketrealm/shared/constants/combatActionDefinitions';
import { prisma, Prisma } from '@pocketrealm/database';
import type { CombatTemplate, CombatTemplateReaction } from '@pocketrealm/database';
import type {
  Aim, CombatTemplateSlotData, CombatTemplateData, ReactionConditionType, SlotCondition,
} from '@pocketrealm/shared';
import { PREMIUM_CONSTANTS, SKILL_POINT_CONSTANTS } from '@pocketrealm/shared';
import { AppError } from '../middleware/errorHandler';
import { lockPlayers } from '../utils/rowLocks';
import { getHasActivePremiumEntitlement } from './premiumEntitlement';

interface CreateSlotInput {
  sortOrder?: number;
  actionId: string;
  condition?: SlotCondition;
  thenActionId?: string;
  aim?: Aim;
}

/** Their order in the list is the order in which they are checked. */
interface CreateReactionInput {
  actionId: string;
  condition: SlotCondition<ReactionConditionType>;
  aim?: Aim;
}

const TEMPLATE_PARTS = {
  slots: { orderBy: { sortOrder: 'asc' }, include: { aim: true } },
  reactions: { orderBy: { sortOrder: 'asc' } },
} satisfies Prisma.CombatTemplateInclude;

type TemplateRecord = Prisma.CombatTemplateGetPayload<{ include: typeof TEMPLATE_PARTS }>;

function toConditionColumns({ resource, threshold, effectName }: Partial<SlotCondition<ReactionConditionType>> = {}) {
  return { resource: resource ?? null, threshold: threshold ?? null, effectName: effectName ?? null };
}

function toCondition<Type extends ReactionConditionType>(
  type: Type,
  { resource, threshold, effectName }: Pick<CombatTemplateReaction, 'resource' | 'threshold' | 'effectName'>,
): SlotCondition<Type> {
  return {
    type,
    ...(resource ? { resource } : {}),
    ...(threshold != null ? { threshold } : {}),
    ...(effectName ? { effectName } : {}),
  };
}

function toSlotData(slot: TemplateRecord['slots'][number]): CombatTemplateSlotData {
  return {
    id: slot.id,
    sortOrder: slot.sortOrder,
    actionId: slot.actionId,
    ...(slot.conditionType ? {
      condition: toCondition(slot.conditionType, slot),
      thenActionId: slot.thenActionId ?? undefined,
    } : {}),
    ...(slot.aim ? { aim: slot.aim.aim } : {}),
  };
}

function toReactionData(reaction: CombatTemplateReaction): CombatTemplateSlotData {
  return {
    id: reaction.id,
    sortOrder: reaction.sortOrder,
    actionId: reaction.actionId,
    condition: toCondition(reaction.conditionType, reaction),
    ...(reaction.aim ? { aim: reaction.aim } : {}),
    isReaction: true,
  };
}

function toTemplateData(record: TemplateRecord): CombatTemplateData {
  return {
    id: record.id,
    playerId: record.playerId,
    name: record.name,
    isActive: record.isActive,
    slots: record.slots.map(toSlotData),
    reactions: record.reactions.map(toReactionData),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

/** A template of this player. Hold the player first, so that it is still there when it changes. */
async function getOwnTemplate(tx: Prisma.TransactionClient, playerId: string, templateId: string): Promise<CombatTemplate> {
  const template = await tx.combatTemplate.findFirst({
    where: { id: templateId, playerId },
  });
  if (!template) throw new AppError(404, 'Template not found', 'NOT_FOUND');
  return template;
}

/** Replaces the slots, the reactions or both, and returns the whole template. */
async function replaceTemplateParts(
  tx: Prisma.TransactionClient,
  templateId: string,
  slots?: CreateSlotInput[],
  reactions?: CreateReactionInput[],
): Promise<CombatTemplateData> {
  if (slots) {
    const rows = slots.map((slot, index) => ({
      id: randomUUID(),
      templateId,
      sortOrder: slot.sortOrder ?? index,
      actionId: slot.actionId,
      conditionType: slot.condition?.type ?? null,
      ...toConditionColumns(slot.condition),
      thenActionId: slot.thenActionId ?? null,
    }));
    const aims = slots.flatMap(({ aim }, index) => (aim ? [{ slotId: rows[index].id, aim }] : []));
    await tx.combatTemplateSlot.deleteMany({ where: { templateId } });
    await tx.combatTemplateSlot.createMany({ data: rows });
    if (aims.length > 0) await tx.combatTemplateSlotAim.createMany({ data: aims });
  }
  if (reactions) {
    await tx.combatTemplateReaction.deleteMany({ where: { templateId } });
    await tx.combatTemplateReaction.createMany({
      data: reactions.map(({ actionId, condition, aim }, sortOrder) => ({
        templateId,
        sortOrder,
        actionId,
        conditionType: condition.type,
        ...toConditionColumns(condition),
        aim: aim ?? null,
      })),
    });
  }
  return toTemplateData(await tx.combatTemplate.findUniqueOrThrow({ where: { id: templateId }, include: TEMPLATE_PARTS }));
}

export async function createTemplate(
  playerId: string,
  name: string,
  slots: CreateSlotInput[],
  unlockedActions: string[] = [],
  reactions: CreateReactionInput[] = [],
): Promise<CombatTemplateData> {
  return prisma.$transaction(async (tx) => {
    await lockPlayers(tx, playerId);
    const count = await tx.combatTemplate.count({ where: { playerId } });
    const templateLimit = await getHasActivePremiumEntitlement(tx, playerId)
      ? PREMIUM_CONSTANTS.TEMPLATE_LIMIT_CHAMPION
      : PREMIUM_CONSTANTS.TEMPLATE_LIMIT_FREE;

    if (count >= templateLimit) {
      throw new AppError(400, `Maximum ${templateLimit} templates allowed`, 'TEMPLATE_LIMIT');
    }

    validateTemplateSlots(slots, unlockedActions);
    validateActions(reactions, unlockedActions);

    const isFirst = count === 0;
    const { id } = await tx.combatTemplate.create({ data: { playerId, name, isActive: isFirst } });
    return replaceTemplateParts(tx, id, slots, reactions);
  });
}

export async function getTemplates(playerId: string): Promise<CombatTemplateData[]> {
  const records = await prisma.combatTemplate.findMany({
    where: { playerId },
    orderBy: { createdAt: 'asc' },
    include: TEMPLATE_PARTS,
  });
  return records.map(toTemplateData);
}

/** What the player does in a fight: the reactions, then the slots. */
export async function getActiveTemplate(playerId: string): Promise<CombatTemplateSlotData[]> {
  const record = await prisma.combatTemplate.findFirst({
    where: { playerId, isActive: true },
    include: TEMPLATE_PARTS,
  });

  if (!record) {
    return [{ id: 'default', sortOrder: 0, actionId: SKILL_POINT_CONSTANTS.DEFAULT_ACTION_ID }];
  }

  return [...record.reactions.map(toReactionData), ...record.slots.map(toSlotData)];
}

export async function setActiveTemplate(playerId: string, templateId: string): Promise<void> {
  await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    await lockPlayers(tx, playerId);
    await getOwnTemplate(tx, playerId, templateId);
    await tx.combatTemplate.updateMany({
      where: { playerId },
      data: { isActive: false },
    });
    await tx.combatTemplate.update({
      where: { id: templateId },
      data: { isActive: true },
    });
  });
}

/** Leaves alone what isn't given. */
export async function updateTemplate(
  playerId: string,
  templateId: string,
  name?: string,
  slots?: CreateSlotInput[],
  unlockedActions: string[] = [],
  reactions?: CreateReactionInput[],
): Promise<CombatTemplateData> {
  return prisma.$transaction(async (tx) => {
    // Two that replace the slots at the same moment would both add theirs
    await lockPlayers(tx, playerId);
    await getOwnTemplate(tx, playerId, templateId);

    if (slots) {
      validateTemplateSlots(slots, unlockedActions);
    }
    if (reactions) {
      validateActions(reactions, unlockedActions);
    }
    if (name !== undefined) {
      await tx.combatTemplate.update({
        where: { id: templateId },
        data: { name },
      });
    }
    return replaceTemplateParts(tx, templateId, slots, reactions);
  });
}

export async function deleteTemplate(playerId: string, templateId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await lockPlayers(tx, playerId);
    const template = await getOwnTemplate(tx, playerId, templateId);
    if (template.isActive) {
      throw new AppError(400, 'Cannot delete the active template', 'ACTIVE_TEMPLATE');
    }

    await tx.combatTemplate.delete({ where: { id: templateId } });
  });
}

export function validateTemplateSlots(
  slots: CreateSlotInput[],
  unlockedActions: string[] = [],
): void {
  if (slots.length === 0) {
    throw new AppError(400, 'Template must have at least one action', 'EMPTY_TEMPLATE');
  }
  validateActions(slots, unlockedActions);
}

/**
 * Condition field consistency (resource/threshold, effectName) is validated by Zod schemas in the route layer. Here we
 * only check that the actions exist (prevents corrupt templates) and are available.
 */
function validateActions(
  entries: readonly Pick<CreateSlotInput, 'actionId' | 'thenActionId'>[],
  unlockedActions: string[],
): void {
  const allAvailable = new Set([
    ...ALWAYS_AVAILABLE_ACTION_IDS,
    ...unlockedActions,
  ]);

  for (const actionId of entries.flatMap((entry) => [entry.actionId, entry.thenActionId])) {
    if (!actionId) continue;
    if (!BASE_ACTION_DEFINITIONS[actionId]) {
      throw new AppError(400, `Unknown action '${actionId}'`, 'UNKNOWN_ACTION');
    }
    if (!allAvailable.has(actionId)) {
      throw new AppError(400, `Action '${actionId}' is not available`, 'ACTION_UNAVAILABLE');
    }
  }
}
