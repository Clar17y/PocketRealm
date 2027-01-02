import type {
  ConsumableEffect,
  CraftDestination,
  CraftOrderOffer,
  CraftOrderRarity,
  CraftOrderSummary,
  QuestProgressUpdate,
  StateUpdates,
} from '@pocketrealm/shared';
import { fetchApi, type TurnStateResponse, type TaxInfo } from './core';
import type { EventModifierBadge } from './combat';

export type CraftingConsumableEffect = Omit<ConsumableEffect, 'value'> & {
  value?: number;
};

export interface CraftingRecipeResultTemplate {
  id: string;
  name: string;
  itemType: string;
  weightClass: 'heavy' | 'medium' | 'light' | null;
  setId: string | null;
  slot: string | null;
  tier: number;
  baseStats: Record<string, unknown>;
  requiredSkill: string | null;
  requiredLevel: number;
  maxDurability: number;
  stackable: boolean;
  consumableEffect: CraftingConsumableEffect | null;
}

export interface CraftingRecipeResponse {
  id: string;
  skillType: string;
  requiredLevel: number;
  isAdvanced: boolean;
  isDiscovered: boolean;
  discoveryHint: string | null;
  soulbound: boolean;
  mobFamilyId: string | null;
  resultTemplate: CraftingRecipeResultTemplate;
  turnCost: number;
  materials: Array<{ templateId: string; quantity: number }>;
  materialTemplates: Array<{ id: string; name: string; itemType: string; stackable: boolean }>;
  xpReward: number;
}

export interface CraftingRecipesResponse {
  recipes: CraftingRecipeResponse[];
  zoneCraftingLevel: number | null;
  zoneName: string | null;
  /** Missing if the server takes no orders. */
  craftOrders?: CraftOrderOffer;
}

// Inventory

export interface InventoryItemTemplate {
  id: string;
  name: string;
  itemType: string;
  weightClass: 'heavy' | 'medium' | 'light' | null;
  slot: string | null;
  tier: number;
  baseStats: Record<string, unknown>;
  requiredSkill: string | null;
  requiredLevel: number;
  maxDurability: number;
  stackable: boolean;
  sellPrice: number | null;
  flavorText: string | null;
}

export interface InventoryItem {
  id: string;
  templateId: string;
  ownerId: string;
  rarity: 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';
  currentDurability: number | null;
  maxDurability: number | null;
  quantity: number;
  bonusStats: Record<string, number> | null;
  createdAt: string;
  template: InventoryItemTemplate;
  equippedSlot: string | null;
}

export async function getInventory() {
  return fetchApi<{
    items: InventoryItem[];
    capacity: number;
    usedSlots: number;
    materialTotals?: Record<string, number>;
  }>('/api/v1/inventory');
}

export async function destroyInventoryItem(id: string, quantity?: number) {
  const q = quantity ? `?quantity=${quantity}` : '';
  return fetchApi<{ destroyed: boolean; itemId: string; remainingQuantity?: number }>(`/api/v1/inventory/${id}${q}`, {
    method: 'DELETE',
  });
}

export async function useItem(itemId: string) {
  return fetchApi<{
    itemName: string;
    previousHp: number;
    currentHp: number;
    maxHp: number;
    healedAmount: number;
    remainingQuantity: number | null;
  }>('/api/v1/inventory/use', {
    method: 'POST',
    body: JSON.stringify({ itemId }),
  });
}

export async function repairItem(itemId: string) {
  return fetchApi<{
    repaired: boolean;
    turns?: TurnStateResponse;
    itemId: string;
    name?: string;
    currentDurability: number | null;
    maxDurability: number | null;
    maxDurabilityDecay?: number;
    destroyed?: boolean;
  }>('/api/v1/inventory/repair', {
    method: 'POST',
    body: JSON.stringify({ itemId }),
  });
}

export async function repairAllEquipped() {
  return fetchApi<{
    repaired: boolean;
    turns?: TurnStateResponse;
    totalTurnCost: number;
    items: Array<{
      itemId: string;
      name: string;
      slot: string;
      turnCost: number;
      currentDurability: number;
      maxDurability: number;
      maxDurabilityDecay: number;
      destroyed: boolean;
    }>;
  }>('/api/v1/inventory/repair-equipped', {
    method: 'POST',
  });
}

// Equipment

export async function equip(itemId: string, slot: string) {
  return fetchApi<{ success: true }>('/api/v1/equipment/equip', {
    method: 'POST',
    body: JSON.stringify({ itemId, slot }),
  });
}

export async function unequip(slot: string) {
  return fetchApi<{ success: true }>('/api/v1/equipment/unequip', {
    method: 'POST',
    body: JSON.stringify({ slot }),
  });
}

// Gathering

export interface GatheringNodesQuery {
  page?: number;
  pageSize?: number;
  zoneId?: string;
  resourceType?: string;
  skillRequired?: 'mining' | 'foraging' | 'woodcutting';
}

export interface GatheringNodesResponse {
  nodes: Array<{
    id: string;
    templateId: string;
    zoneId: string;
    zoneName: string;
    resourceType: string;
    resourceTypeCategory: string;
    skillRequired: string;
    levelRequired: number;
    baseYield: number;
    remainingCapacity: number;
    maxCapacity: number;
    sizeName: string;
    discoveredAt: string;
    weathered: boolean;
    eventModifiers?: EventModifierBadge[];
  }>;
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
    hasPrevious: boolean;
  };
  filters: {
    zones: Array<{ id: string; name: string }>;
    resourceTypes: string[];
  };
}

export async function getGatheringNodes(query: GatheringNodesQuery = {}) {
  const params = new URLSearchParams();
  if (query.page !== undefined) params.set('page', String(query.page));
  if (query.pageSize !== undefined) params.set('pageSize', String(query.pageSize));
  if (query.zoneId) params.set('zoneId', query.zoneId);
  if (query.resourceType) params.set('resourceType', query.resourceType);
  if (query.skillRequired) params.set('skillRequired', query.skillRequired);

  const suffix = params.toString();
  return fetchApi<GatheringNodesResponse>(`/api/v1/gathering/nodes${suffix ? `?${suffix}` : ''}`);
}

export async function mine(playerNodeId: string, turns: number) {
  return fetchApi<{
    logId: string;
    turns: TurnStateResponse;
    node: {
      id: string;
      templateId: string;
      zoneId: string;
      zoneName: string;
      resourceType: string;
      levelRequired: number;
      remainingCapacity: number;
      nodeDepleted: boolean;
    };
    results: {
      actions: number;
      baseYield: number;
      yieldMultiplier: number;
      totalMultiplier?: number;
      championMultiplier?: number;
      totalYield: number;
      capacityLimited?: boolean;
      itemTemplateId: string;
      itemId: string;
    };
    xp: {
      skillType: string;
      xpAfterEfficiency: number;
      efficiency: number;
      leveledUp: boolean;
      newLevel: number;
      atDailyCap: boolean;
      newTotalXp: number;
      newDailyXpGained: number;
      characterXpGain: number;
      characterXpAfter: number;
      characterLevelBefore: number;
      characterLevelAfter: number;
      attributePointsAfter: number;
      characterLeveledUp: boolean;
    };
    gemCrit?: { itemTemplateId: string; gemName: string; gemsFound: number };
    activeEvents?: Array<{ title: string; effectType: string; effectValue: number }>;
    yieldBreakdown?: {
      baseYieldPerAction: number;
      totalYieldPerAction: number;
      totalMultiplier?: number;
      championMultiplier?: number;
      bonusMultiplier?: number;
      rawTotalYield?: number;
      unclampedRawYield?: number;
      capacityLimited?: boolean;
      eventModifier: number;
      turnCostPerAction?: number;
      eventTitle: string | null;
    };
    tax: TaxInfo | null;
    questProgress?: QuestProgressUpdate[];
    stateUpdates?: StateUpdates;
  }>('/api/v1/gathering/mine', {
    method: 'POST',
    body: JSON.stringify({ playerNodeId, turns }),
  });
}

// Crafting

export async function getCraftingRecipes() {
  return fetchApi<CraftingRecipesResponse>('/api/v1/crafting/recipes');
}

export interface CraftResponse {
  logId: string;
  turns: TurnStateResponse & { spent: number };
  crafted: { recipeId: string; resultTemplateId: string; quantity: number; craftedItemIds: string[] };
  craftedItemDetails: Array<{
    id: string;
    isCrit: boolean;
    rarity: 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';
    bonusStats?: Record<string, number>;
  }>;
  xp: {
    skillType: string;
    xpAfterEfficiency: number;
    efficiency: number;
    leveledUp: boolean;
    newLevel: number;
    atDailyCap: boolean;
    newTotalXp: number;
    newDailyXpGained: number;
    characterXpGain: number;
    characterXpAfter: number;
    characterLevelBefore: number;
    characterLevelAfter: number;
    attributePointsAfter: number;
    characterLeveledUp: boolean;
  };
  tax: TaxInfo | null;
  questProgress?: QuestProgressUpdate[];
  stateUpdates?: StateUpdates;
}

/** Only a server that takes orders knows the stash as a destination. */
export async function craft(recipeId: string, quantity: number = 1, destination: CraftDestination = 'inventory') {
  return fetchApi<CraftResponse>('/api/v1/crafting/craft', {
    method: 'POST',
    body: JSON.stringify({ recipeId, quantity, ...(destination === 'stash' && { destination }) }),
  });
}

export interface CraftOrderRequest {
  recipeId: string;
  rarity: CraftOrderRarity;
  pieces: number;
  maxCrafts: number;
  destination: CraftDestination;
}

/** The finished pieces come first in `craftedItemDetails`, then what is left over. */
export interface CraftOrderResponse extends CraftResponse {
  order: CraftOrderSummary;
}

export async function orderCraft(order: CraftOrderRequest) {
  return fetchApi<CraftOrderResponse>('/api/v1/crafting/order', {
    method: 'POST',
    body: JSON.stringify(order),
  });
}

export async function salvage(itemId: string) {
  return fetchApi<{
    logId: string;
    turns: TurnStateResponse;
    salvage: {
      salvagedItemId: string;
      salvagedTemplateId: string;
      returnedMaterials: Array<{ templateId: string; name: string; quantity: number }>;
    };
    tax: TaxInfo | null;
  }>('/api/v1/crafting/salvage', {
    method: 'POST',
    body: JSON.stringify({ itemId }),
  });
}

export async function salvageBatch(itemIds: string[]) {
  return fetchApi<{
    logId: string;
    turns: TurnStateResponse;
    salvaged: Array<{ itemId: string; templateName: string; turnCost: number }>;
    returnedMaterials: Array<{ templateId: string; name: string; quantity: number }>;
    totalTurnCost: number;
    tax: TaxInfo | null;
  }>('/api/v1/crafting/salvage/batch', {
    method: 'POST',
    body: JSON.stringify({ itemIds }),
  });
}

export async function forgeUpgrade(itemId: string, sacrificialItemId: string) {
  return fetchApi<{
    logId: string;
    turns: TurnStateResponse;
    forge: {
      action: 'upgrade';
      success: boolean;
      destroyed: boolean;
      itemId: string;
      fromRarity: 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';
      toRarity: 'uncommon' | 'rare' | 'epic' | 'legendary';
      successChance: number;
      adjustedChance?: number;
      roll: number;
      sacrificialItemId: string;
      bonusStats?: Record<string, number> | null;
      buffUsed?: string | null;
      protected?: boolean;
    };
    tax: TaxInfo | null;
  }>('/api/v1/crafting/forge/upgrade', {
    method: 'POST',
    body: JSON.stringify({ itemId, sacrificialItemId }),
  });
}

export async function forgeReroll(itemId: string, sacrificialItemId: string) {
  return fetchApi<{
    logId: string;
    turns: TurnStateResponse;
    forge: {
      action: 'reroll';
      success: true;
      itemId: string;
      rarity: 'uncommon' | 'rare' | 'epic' | 'legendary';
      sacrificialItemId: string;
      bonusStats: Record<string, number> | null;
    };
    tax: TaxInfo | null;
  }>('/api/v1/crafting/forge/reroll', {
    method: 'POST',
    body: JSON.stringify({ itemId, sacrificialItemId }),
  });
}

// Sell

export async function sellItem(itemId: string, quantity?: number) {
  return fetchApi<{ goldEarned: number; newGold: number }>('/api/v1/inventory/sell', {
    method: 'POST',
    body: JSON.stringify({ itemId, quantity }),
  });
}

export async function sellBulk(itemIds: string[]) {
  return fetchApi<{ totalGoldEarned: number; newGold: number; soldCount: number }>('/api/v1/inventory/sell/bulk', {
    method: 'POST',
    body: JSON.stringify({ itemIds }),
  });
}

// Stash

export async function getStash() {
  return fetchApi<{
    items: InventoryItem[];
  }>('/api/v1/inventory/stash');
}

export async function depositToStash(itemId: string, quantity?: number) {
  return fetchApi<{ success: true }>('/api/v1/inventory/stash/deposit', {
    method: 'POST',
    body: JSON.stringify({ itemId, quantity }),
  });
}

export async function depositBatchToStash(itemIds: string[]) {
  return fetchApi<{ depositedCount: number }>('/api/v1/inventory/stash/deposit/batch', {
    method: 'POST',
    body: JSON.stringify({ itemIds }),
  });
}

export async function withdrawBatchFromStash(itemIds: string[]) {
  return fetchApi<{ withdrawnCount: number }>('/api/v1/inventory/stash/withdraw/batch', {
    method: 'POST',
    body: JSON.stringify({ itemIds }),
  });
}

export async function withdrawFromStash(itemId: string, quantity?: number) {
  return fetchApi<{ success: true }>('/api/v1/inventory/stash/withdraw', {
    method: 'POST',
    body: JSON.stringify({ itemId, quantity }),
  });
}

// Loot

export interface PendingLootItem {
  templateId: string;
  templateName: string;
  rarity: string;
  quantity: number;
  bonusStats: Record<string, number> | null;
  currentDurability: number | null;
  maxDurability: number | null;
}

export async function fetchPendingLoot(sessionId: string) {
  return fetchApi<{ items: PendingLootItem[] }>(`/api/v1/inventory/loot/${sessionId}`);
}

export async function claimLoot(sessionId: string, selectedIndices: number[]) {
  return fetchApi<{ success: true; stateUpdates?: StateUpdates }>('/api/v1/inventory/loot/claim', {
    method: 'POST',
    body: JSON.stringify({ sessionId, selectedIndices }),
  });
}
