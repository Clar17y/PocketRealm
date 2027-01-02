import { useCallback } from 'react';
import { trackEvent, trackOnce } from '@/lib/analytics';
import { craft, orderCraft, type ApiResponse, type CraftOrderRequest, type CraftOrderResponse, type CraftResponse } from '@/lib/api';
import type { CraftDestination, InventoryItemDTO, QuestProgressUpdate } from '@pocketrealm/shared';
import { describeOrder } from '@/lib/craftOrders';
import { TUTORIAL_STEP_CRAFT, TUTORIAL_STEP_REFINE } from '@/lib/tutorial';
import { prettyStatName, formatStatValue } from '@/lib/statFormat';
import { applyStateUpdates, type StateSetters } from '../applyStateUpdates';
import type { ActivityLogEntry } from '../gameController.types';
import { nowStamp } from './useActivityLog';

type RunAction = (name: string, fn: () => Promise<void>) => Promise<void>;

interface CraftingRecipeForAction {
  id: string;
  turnCost: number;
  materials: Array<{ templateId: string; quantity: number }>;
  materialTemplates: Array<{ id: string; name: string }>;
  resultTemplate: { name: string };
}

interface UseCraftingActionsParams {
  craftingRecipes: CraftingRecipeForAction[];
  runAction: RunAction;
  pushLog: (...entries: ActivityLogEntry[]) => void;
  setTurns: (turns: number) => void;
  setActionError: (message: string) => void;
  stateSetters: StateSetters;
  /** Marks items as seen, without the loot window */
  rememberItems: (items: InventoryItemDTO[]) => void;
  updateQuestProgress: (updates?: QuestProgressUpdate[]) => void;
  advanceTutorial: (fromStep: number) => void | Promise<void>;
}

function describeCraft(data: CraftResponse, itemName: string, destination: CraftDestination): string[] {
  const crits = data.craftedItemDetails.flatMap(({ isCrit, rarity, bonusStats }) => {
    const rarityLabel = rarity !== 'uncommon' ? ` ${rarity}` : '';
    return Object.entries((isCrit && bonusStats) || {}).map(([stat, value]) =>
      `Critical${rarityLabel} craft! +${formatStatValue(stat, value)} ${prettyStatName(stat)}.`);
  });
  return [`Crafted ${itemName} x${data.crafted.quantity}${destination === 'stash' ? ' into the stash' : ''}.`, ...crits];
}

export function useCraftingActions({
  craftingRecipes,
  runAction,
  pushLog,
  setTurns,
  setActionError,
  stateSetters,
  rememberItems,
  updateQuestProgress,
  advanceTutorial,
}: UseCraftingActionsParams) {
  /** Everything that follows from a craft or an order. `describe` says what was made. */
  const applyCraft = useCallback(async <T extends CraftResponse>(
    data: T,
    describe: (data: T, itemName: string) => string[],
    setters: StateSetters = stateSetters,
  ) => {
    setTurns(data.turns.currentTurns);
    updateQuestProgress(data.questProgress);

    const recipe = craftingRecipes.find((entry) => entry.id === data.crafted.recipeId);
    const timestamp = nowStamp();
    const log = (type: ActivityLogEntry['type'], message: string): ActivityLogEntry => ({ timestamp, type, message });
    const skillName = data.xp.skillType.charAt(0).toUpperCase() + data.xp.skillType.slice(1);
    const newLogs: ActivityLogEntry[] = [];

    if (recipe) {
      const materialsUsed = recipe.materials
        .map((material) => {
          const meta = recipe.materialTemplates.find((template) => template.id === material.templateId);
          const consumed = material.quantity * data.crafted.quantity;
          return `${meta?.name ?? 'Unknown'} x${consumed}`;
        })
        .join(', ');
      newLogs.push(log('info', `Used materials: ${materialsUsed}.`));
    }

    newLogs.push(...describe(data, recipe?.resultTemplate.name ?? 'item').map((message) => log('success', message)));
    newLogs.push(log('success', `Gained ${data.xp.xpAfterEfficiency.toLocaleString()} ${skillName} XP.`));
    if (data.xp.leveledUp) newLogs.push(log('success', `${skillName} leveled up to ${data.xp.newLevel}!`));
    if (data.xp.atDailyCap) newLogs.push(log('info', `${skillName} has reached the daily XP cap.`));

    pushLog(...newLogs);
    applyStateUpdates(data.stateUpdates, setters);
    trackEvent('action', { type: data.xp.skillType, turns: data.turns.spent });
    trackOnce('first_craft', { skill: data.xp.skillType });
    if (data.xp.leveledUp) {
      trackEvent('level_up', { skill: data.xp.skillType, level: data.xp.newLevel });
    }
    await advanceTutorial(TUTORIAL_STEP_REFINE);
    await advanceTutorial(TUTORIAL_STEP_CRAFT);
  }, [advanceTutorial, craftingRecipes, pushLog, setTurns, stateSetters, updateQuestProgress]);

  const handleCraft = useCallback(async (recipeId: string, quantity: number = 1, destination: CraftDestination = 'inventory') => {
    await runAction('crafting', async () => {
      const { data, error } = await craft(recipeId, quantity, destination);
      if (data) await applyCraft(data, (made, itemName) => describeCraft(made, itemName, destination));
      else setActionError(error?.message ?? 'Crafting failed');
    });
  }, [applyCraft, runAction, setActionError]);

  /** The window of the order shows what came out of it, also an error. So the new pieces don't open the loot window. */
  const handleCraftOrder = useCallback(async (order: CraftOrderRequest) => {
    let response: ApiResponse<CraftOrderResponse> = { error: { message: 'Another action is still running.', code: 'BUSY' } };
    await runAction('crafting', async () => {
      response = await orderCraft(order);
      if (response.data) await applyCraft(response.data, describeOrder, { ...stateSetters, onInventoryAdded: rememberItems });
    });
    return response;
  }, [applyCraft, rememberItems, runAction, stateSetters]);

  return { handleCraft, handleCraftOrder };
}
