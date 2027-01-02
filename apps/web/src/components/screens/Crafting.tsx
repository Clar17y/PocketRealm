'use client';

import { useEffect, useState } from 'react';
import { PixelCard } from '@/components/PixelCard';
import { PixelButton } from '@/components/PixelButton';
import { KnockoutBanner } from '@/components/KnockoutBanner';
import { ActivityLockBanner } from '@/components/common/ActivityLockBanner';
import { NpcDialogueBanner } from '@/components/common/NpcDialogueBanner';
import { useNpcDialogue } from '@/hooks/useNpcDialogue';
import { Archive, Backpack, Hourglass, Sparkles, CheckCircle, XCircle, Lock } from 'lucide-react';
import { CRAFTING_CONSTANTS, type CraftDestination, type CraftOrderOffer } from '@pocketrealm/shared';
import type { CraftOrderTerms } from '@pocketrealm/game-engine';
import { RARITY_COLORS, type Rarity } from '@/lib/rarity';
import { ActivityLog } from '@/components/ActivityLog';
import { inflateCost } from '@/lib/taxCalc';
import type { ActivityLogEntry } from '@/app/game/gameController.types';
import { statEntries, prettyStatName, formatStatValue } from '@/lib/statFormat';
import type { ApiResponse, CraftingConsumableEffect, CraftOrderRequest, CraftOrderResponse } from '@/lib/api';
import { CraftOrderWindow } from '@/components/crafting/CraftOrderWindow';
import { ItemIcon } from '@/components/common/ItemIcon';
import { JewellerySet } from '@/components/common/JewellerySet';
import { SkillHeader } from '@/components/common/SkillHeader';
import { Stepper } from '@/components/common/Stepper';
import { ScreenContainer } from '../common/ScreenContainer';
import { DockedActionBar } from '../common/DockedActionBar';

interface Material {
  name: string;
  icon: string;
  imageSrc?: string;
  required: number;
  owned: number;
}

interface Recipe {
  id: string;
  name: string;
  icon?: string;
  imageSrc?: string;
  isAdvanced?: boolean;
  isDiscovered?: boolean;
  discoveryHint?: string | null;
  soulbound?: boolean;
  stackable?: boolean;
  resultQuantity: number;
  requiredLevel: number;
  turnCost: number;
  xpReward: number;
  baseStats: Record<string, unknown>;
  consumableEffect?: CraftingConsumableEffect | null;
  materials: Material[];
  rarity: Rarity;
  /** Only for gear that can be ordered */
  orderTerms?: Omit<CraftOrderTerms, 'rarity'>;
}

/** What only some servers can do: put crafts into the stash, and craft and forge until a wanted piece is done */
interface CraftOrders {
  offer: CraftOrderOffer;
  turns: number;
  onOrder: (order: CraftOrderRequest) => Promise<ApiResponse<CraftOrderResponse>>;
}

import type { NpcKey } from '@pocketrealm/shared/constants/npcDialogue';

const CRAFTING_NPC_MAP: Record<string, Record<string, NpcKey>> = {
  weaponsmithing: {
    millbrook: 'kessa-weaponsmithing',
    thornwall: 'thornwall-weaponsmithing',
  },
  armorsmithing: {
    millbrook: 'kessa-armorsmithing',
    thornwall: 'thornwall-armorsmithing',
  },
  refining: {
    millbrook: 'kessa-refining',
    thornwall: 'thornwall-refining',
  },
  alchemy: {
    millbrook: 'millbrook-herbalist',
    thornwall: 'thornwall-herbalist',
  },
  leatherworking: {
    millbrook: 'millbrook-artisan-leatherworking',
    thornwall: 'thornwall-artisan-leatherworking',
  },
  tailoring: {
    millbrook: 'millbrook-artisan-tailoring',
    thornwall: 'thornwall-artisan-tailoring',
  },
  jewelcrafting: {
    millbrook: 'millbrook-jeweller',
    thornwall: 'thornwall-jeweller',
  },
  weaving: {
    millbrook: 'millbrook-artisan-weaving',
    thornwall: 'thornwall-artisan-weaving',
  },
  tanning: {
    millbrook: 'millbrook-artisan-tanning',
    thornwall: 'thornwall-artisan-tanning',
  },
};

function getCraftingNpc(skillType: string, zoneName: string | null): NpcKey | undefined {
  const zoneMap = CRAFTING_NPC_MAP[skillType];
  if (!zoneMap) return undefined;
  const key = (zoneName ?? '').toLowerCase();
  return zoneMap[key] ?? zoneMap['millbrook'];
}

function formatRoundCount(rounds: number): string {
  return `${rounds} round${rounds === 1 ? '' : 's'}`;
}

function formatEffectValue(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, '');
}

function formatEffectPercent(value: number): string {
  return `${formatEffectValue(value * 100)}%`;
}

function finiteEffectValue(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function withDuration(text: string, duration: number | undefined): string {
  return duration ? `${text} for ${formatRoundCount(duration)}` : text;
}

function assertNeverEffect(type: never): null {
  void type;
  return null;
}

function formatConsumableEffect(effect: CraftingConsumableEffect | null | undefined): string | null {
  if (!effect) return null;

  const value = finiteEffectValue(effect.value);

  switch (effect.type) {
    case 'heal_flat':
      return value === null ? 'Restores HP' : `Restores ${formatEffectValue(value)} HP`;
    case 'heal_percent':
      return value === null ? 'Restores HP' : `Restores ${formatEffectPercent(value)} HP`;
    case 'restore_stamina':
      return value === null ? 'Restores stamina' : `Restores ${formatEffectValue(value)} stamina`;
    case 'restore_mana':
      return value === null ? 'Restores mana' : `Restores ${formatEffectValue(value)} mana`;
    case 'cleanse_magic_dot':
      if (value === null) return 'Cleanses 1 magic DoT';
      if (value <= 0) return 'Cleanses all magic DoTs';
      return `Cleanses ${formatEffectValue(value)} magic DoT${value === 1 ? '' : 's'}`;
    case 'buff_attack':
      return withDuration(
        value === null ? 'Increases attack' : `Increases attack by ${formatEffectPercent(value)}`,
        effect.duration,
      );
    case 'buff_defence':
      return withDuration(
        value === null ? 'Increases defence and magic defence' : `Increases defence and magic defence by ${formatEffectValue(value)}`,
        effect.duration,
      );
    default:
      return assertNeverEffect(effect.type);
  }
}

interface CraftingProps {
  skillType?: string;
  skillName: string;
  skillLevel: number;
  xpRate: number;
  recipes: Recipe[];
  onCraft: (recipeId: string, quantity: number, destination: CraftDestination) => void;
  orders?: CraftOrders | null;
  activityLog: ActivityLogEntry[];
  isRecovering?: boolean;
  recoveryCost?: number | null;
  zoneCraftingLevel: number | null;
  zoneName: string | null;
  defaultMaxQuantity?: boolean;
  guildTaxRate?: number;
  backpackFull?: boolean;
  isOverEncumbered?: boolean;
  isActivityLocked?: boolean;
  activityLockReason?: 'encounter' | 'expedition' | null;
  availableSlots?: number;
  showNpcDialogue?: boolean;
}


export function Crafting({ skillType, skillName, skillLevel, xpRate, recipes, onCraft, orders, activityLog, isRecovering = false, recoveryCost, zoneCraftingLevel, zoneName, defaultMaxQuantity = false, guildTaxRate = 0, backpackFull = false, isOverEncumbered = false, isActivityLocked = false, activityLockReason, availableSlots = 0, showNpcDialogue = true }: CraftingProps) {
  const [selectedRecipeId, setSelectedRecipeId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [destination, setDestination] = useState<CraftDestination>('inventory');
  const [isOrdering, setIsOrdering] = useState(false);
  const npcKey = skillType ? getCraftingNpc(skillType, zoneName) : undefined;
  const { dialogueEvent, triggerDialogueEvent } = useNpcDialogue(npcKey);

  useEffect(() => {
    if (recipes.length === 0) {
      setSelectedRecipeId(null);
      return;
    }
    if (!selectedRecipeId || !recipes.some((recipe) => recipe.id === selectedRecipeId)) {
      setSelectedRecipeId(recipes[0].id);
    }
  }, [recipes, selectedRecipeId]);

  const selectedRecipe = selectedRecipeId ? recipes.find((recipe) => recipe.id === selectedRecipeId) ?? null : null;
  const selectedBaseStats = statEntries(selectedRecipe?.baseStats);
  const selectedEffect = formatConsumableEffect(selectedRecipe?.consumableEffect);
  const selectedRecipeLocked = selectedRecipe?.isAdvanced && selectedRecipe?.isDiscovered === false;
  const selectedLevelLocked = selectedRecipe ? selectedRecipe.requiredLevel > skillLevel : false;

  const noFacility = zoneCraftingLevel === 0;
  const forgeLocked = (recipe: Recipe) =>
    zoneCraftingLevel !== null && recipe.requiredLevel > zoneCraftingLevel;
  const selectedForgeLocked = selectedRecipe ? forgeLocked(selectedRecipe) : false;

  const craftsInStock = (recipe: Recipe): number => {
    if (noFacility) return 0;
    if (forgeLocked(recipe)) return 0;
    if (recipe.requiredLevel > skillLevel) return 0;
    if (recipe.isAdvanced && recipe.isDiscovered === false) return 0;
    if (recipe.materials.length === 0) return 99;
    return Math.min(...recipe.materials.map((m) => Math.floor(m.owned / m.required)));
  };
  const intoStash = destination === 'stash';
  const maxCraftable = (recipe: Recipe): number => {
    if (recipe.stackable) return craftsInStock(recipe);
    return Math.min(craftsInStock(recipe), intoStash ? CRAFTING_CONSTANTS.STASH_MAX_PIECES : availableSlots);
  };

  const selectedMax = selectedRecipe ? maxCraftable(selectedRecipe) : 0;
  const canUseStash = Boolean(orders && selectedRecipe && craftsInStock(selectedRecipe) > 0);
  const tooHeavy = isOverEncumbered && !intoStash;
  const noRoom = backpackFull && !intoStash;

  // Reset quantity when recipe changes or when max changes
  useEffect(() => {
    if (defaultMaxQuantity && selectedRecipe?.stackable && selectedMax > 0) {
      setQuantity(selectedMax);
    } else {
      setQuantity((prev) => Math.max(1, Math.min(prev, selectedMax || 1)));
    }
  }, [selectedRecipeId, selectedMax, defaultMaxQuantity, selectedRecipe?.stackable]);

  const canCraft = (recipe: Recipe) => {
    if (noFacility) return false;
    if (forgeLocked(recipe)) return false;
    if (recipe.requiredLevel > skillLevel) return false;
    if (recipe.isAdvanced && recipe.isDiscovered === false) return false;
    return recipe.materials.every((m) => m.owned >= m.required);
  };

  return (
    <ScreenContainer bottomInset>
      {npcKey && <NpcDialogueBanner npcKey={npcKey} event={dialogueEvent} showDialogue={showNpcDialogue} />}

      {/* Knockout Banner */}
      {isRecovering && (
        <KnockoutBanner action="crafting" recoveryCost={recoveryCost} />
      )}

      {/* Activity Lock Banner */}
      {isActivityLocked && !isRecovering && (
        <ActivityLockBanner activityLockReason={activityLockReason ?? null} action="crafting" />
      )}

      {/* Header */}
      <SkillHeader skillName={skillName} skillLevel={skillLevel} xpRate={xpRate} />

      {/* Recipe List */}
      <div className="space-y-2">
        <h3 className="font-semibold text-[var(--rpg-text-primary)] text-sm">Recipes</h3>
        <div className="space-y-2 max-h-64 overflow-y-auto">
          {recipes.map((recipe) => {
            const isSelected = selectedRecipeId === recipe.id;
            const craftable = canCraft(recipe);
            const levelLocked = recipe.requiredLevel > skillLevel;
            const discoveryLocked = recipe.isAdvanced && recipe.isDiscovered === false;
            const forgeCapLocked = forgeLocked(recipe);
            const listLocked = levelLocked || discoveryLocked || noFacility || forgeCapLocked;

            return (
              <button
                key={recipe.id}
                onClick={() => { setSelectedRecipeId(recipe.id); setQuantity(1); }}
                className={`w-full text-left transition-all ${listLocked ? 'opacity-50' : ''}`}
              >
                <PixelCard
                  padding="sm"
                  className={`${
                    isSelected
                      ? 'border-[var(--rpg-gold)]'
                      : craftable
                      ? 'border-[var(--rpg-green-dark)]'
                      : ''
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className="w-12 h-12 rounded border-2 flex items-center justify-center text-2xl flex-shrink-0"
                      style={{ borderColor: RARITY_COLORS[recipe.rarity] }}
                    >
                      <ItemIcon imageSrc={recipe.imageSrc} name={recipe.name} size="lg" fallback={recipe.icon} />
                    </div>
                    <div className="flex-1">
                      <div className="flex items-baseline justify-between">
                        <h4 className="font-semibold text-[var(--rpg-text-primary)] text-sm flex items-center gap-2">
                          {recipe.name}
                          {recipe.resultQuantity > 1 && (
                            <span className="text-[var(--rpg-text-secondary)] ml-1">x{recipe.resultQuantity}</span>
                          )}
                          {recipe.isAdvanced && (
                            <span className="text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-[var(--rpg-red)] text-white">
                              Advanced
                            </span>
                          )}
                        </h4>
                        <span className="text-[8px] text-[var(--rpg-text-secondary)] font-pixel">Lv. {recipe.requiredLevel}</span>
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        {levelLocked ? (
                          <Lock size={12} color="var(--rpg-text-secondary)" />
                        ) : craftable ? (
                          <CheckCircle size={12} color="var(--rpg-green-light)" />
                        ) : (
                          <XCircle size={12} color="var(--rpg-red)" />
                        )}
                        <span className="text-xs text-[var(--rpg-text-secondary)]">
                          {noFacility
                            ? 'No crafting facilities here'
                            : forgeCapLocked
                            ? `Requires higher-level forge (Lv. ${recipe.requiredLevel})`
                            : levelLocked
                            ? `Unlocks at Lv. ${recipe.requiredLevel}`
                            : discoveryLocked
                            ? 'Recipe not discovered'
                            : craftable
                            ? `Can craft (${maxCraftable(recipe)})`
                            : 'Missing materials'}
                        </span>
                      </div>
                    </div>
                  </div>
                </PixelCard>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Recipe Detail */}
      {selectedRecipe && (
        <PixelCard className="bg-[var(--rpg-background)]">
          <div className="flex items-center gap-3 mb-4">
            <div
              className="w-16 h-16 rounded-lg border-2 flex items-center justify-center text-3xl flex-shrink-0"
              style={{ borderColor: RARITY_COLORS[selectedRecipe.rarity] }}
            >
              <ItemIcon imageSrc={selectedRecipe.imageSrc} name={selectedRecipe.name} size="2xl" fallback={selectedRecipe.icon} />
            </div>
            <div>
              <h3 className="font-bold font-almendra text-[var(--rpg-text-primary)] text-lg">{selectedRecipe.name}</h3>
              <p className="text-xs text-[var(--rpg-text-secondary)] capitalize">
                {selectedRecipe.rarity} - Lv. {selectedRecipe.requiredLevel} Required
                {selectedLevelLocked && (
                  <span className="text-[var(--rpg-red)] ml-1">(Need {selectedRecipe.requiredLevel - skillLevel} more levels)</span>
                )}
              </p>
              {selectedRecipe.isAdvanced && (
                <p className="text-xs text-[var(--rpg-gold)]">
                  Advanced recipe{selectedRecipe.soulbound ? ' - Soulbound result' : ''}
                </p>
              )}
              {selectedRecipeLocked && (
                <p className="text-xs text-[var(--rpg-text-secondary)] mt-1">
                  {selectedRecipe.discoveryHint ?? 'A unique drop from a large encounter site.'}
                </p>
              )}
            </div>
          </div>

          {/* Base Stats / Effects */}
          <div className="space-y-2 mb-4">
            <h4 className="font-semibold text-[var(--rpg-text-primary)] text-sm">
              {selectedEffect ? 'Effect' : 'Base Stats'}
            </h4>
            {selectedEffect ? (
              <div className="text-sm text-[var(--rpg-green-light)]">{selectedEffect}</div>
            ) : selectedBaseStats.length === 0 ? (
              <div className="text-sm text-[var(--rpg-text-secondary)]">No base stats</div>
            ) : (
              selectedBaseStats.map(([stat, value]) => (
                <div key={stat} className="flex items-center justify-between text-sm">
                  <span className="text-[var(--rpg-text-primary)]">{prettyStatName(stat)}</span>
                  <span className="text-[var(--rpg-green-light)] font-pixel text-[12px]">+{formatStatValue(stat, value)}</span>
                </div>
              ))
            )}
            <JewellerySet itemName={selectedRecipe.name} />
          </div>

          {/* Required Materials */}
          <div className="space-y-2 mb-4">
            <h4 className="font-semibold text-[var(--rpg-text-primary)] text-sm">Required Materials</h4>
            {selectedRecipe.materials.map((material, idx) => {
              const totalRequired = material.required * quantity;
              const hasEnough = material.owned >= totalRequired;
              return (
                <div key={idx} className="flex items-center gap-3">
                  <ItemIcon imageSrc={material.imageSrc} name={material.name} size="md" fallback={<span className="text-2xl">{material.icon || '?'}</span>} />
                  <div className="flex-1">
                    <div className="flex justify-between items-baseline">
                      <span className="text-sm text-[var(--rpg-text-primary)]">{material.name}</span>
                      <span
                        className={`text-[12px] font-pixel ${
                          hasEnough ? 'text-[var(--rpg-green-light)]' : 'text-[var(--rpg-red)]'
                        }`}
                      >
                        {material.owned} / {totalRequired}
                      </span>
                    </div>
                  </div>
                  {hasEnough ? (
                    <CheckCircle size={16} color="var(--rpg-green-light)" />
                  ) : (
                    <XCircle size={16} color="var(--rpg-red)" />
                  )}
                </div>
              );
            })}
          </div>

          {/* Cost and Reward */}
          <div className="grid grid-cols-2 gap-3 mb-4">
            <div className="bg-[var(--rpg-surface)] rounded-lg p-3">
              <div className="flex items-center gap-2 mb-1">
                <Hourglass size={16} color="var(--rpg-gold)" />
                <span className="text-xs text-[var(--rpg-text-secondary)]">Turn Cost</span>
              </div>
              {(() => {
                const baseCost = selectedRecipe.turnCost * quantity;
                const inflated = inflateCost(baseCost, guildTaxRate);
                const taxAmount = inflated - baseCost;
                return (
                  <>
                    <div className="text-[24px] text-[var(--rpg-gold)] font-pixel">
                      {inflated}
                      {quantity > 1 && (
                        <span className="text-xs font-normal text-[var(--rpg-text-secondary)] ml-1">
                          ({selectedRecipe.turnCost} ea)
                        </span>
                      )}
                    </div>
                    {taxAmount > 0 && (
                      <div className="text-xs text-[var(--rpg-text-secondary)]">
                        {taxAmount} guild tax
                      </div>
                    )}
                  </>
                );
              })()}
            </div>

            <div className="bg-[var(--rpg-surface)] rounded-lg p-3">
              <div className="flex items-center gap-2 mb-1">
                <Sparkles size={16} color="var(--rpg-blue-light)" />
                <span className="text-xs text-[var(--rpg-text-secondary)]">XP Reward</span>
              </div>
              <div className="text-[24px] text-[var(--rpg-blue-light)] font-pixel">
                {selectedRecipe.xpReward * quantity}
                {quantity > 1 && (
                  <span className="text-xs font-normal text-[var(--rpg-text-secondary)] ml-1">
                    ({selectedRecipe.xpReward} ea)
                  </span>
                )}
              </div>
            </div>
          </div>

        </PixelCard>
      )}

      <ActivityLog entries={activityLog} maxHeight="max-h-48" />

      {selectedRecipe && (
        <DockedActionBar>
          {/* Quantity Selector */}
          {(selectedMax > 1 || canUseStash) && !selectedRecipeLocked && !selectedLevelLocked && (
            <div className="flex items-center justify-between mb-2 bg-[var(--rpg-surface)] rounded-lg p-3">
              {canUseStash ? (
                <button
                  type="button"
                  onClick={() => setDestination(intoStash ? 'inventory' : 'stash')}
                  className="flex items-center gap-1.5 px-2 min-h-[32px] rounded-lg bg-[var(--rpg-background)] text-xs font-semibold text-[var(--rpg-text-primary)] hover:bg-[var(--rpg-border)] transition-colors"
                >
                  {intoStash ? <Archive size={14} /> : <Backpack size={14} />}
                  {intoStash ? 'To stash' : 'To backpack'}
                </button>
              ) : (
                <span className="text-sm font-semibold text-[var(--rpg-text-primary)]">Quantity</span>
              )}
              <div className="flex items-center gap-3">
                <Stepper label="quantity" value={quantity} max={selectedMax} onChange={setQuantity} />
                <button
                  onClick={() => setQuantity(selectedMax)}
                  className="px-2 py-1 rounded text-xs font-semibold bg-[var(--rpg-background)] text-[var(--rpg-text-secondary)] hover:text-[var(--rpg-gold)] transition-colors"
                >
                  Max ({selectedMax})
                </button>
              </div>
            </div>
          )}

          <div className="flex gap-2">
            {/* Craft Button */}
            <PixelButton
              variant="gold"
              size="lg"
              className="min-w-0 flex-1"
              onClick={() => {
                onCraft(selectedRecipe.id, quantity, destination);
                triggerDialogueEvent('buy');
              }}
              disabled={tooHeavy || isRecovering || isActivityLocked || noFacility || selectedMax < 1 || noRoom}
            >
              {isActivityLocked
                ? (activityLockReason === 'encounter' ? 'In Encounter Site' : 'In Expedition')
                : tooHeavy
                ? 'Over-Encumbered'
                : isRecovering
                ? 'Recover First'
                : noFacility
                ? 'No Crafting Facility'
                : noRoom
                ? 'Backpack Full'
                : selectedForgeLocked
                ? 'Requires Higher-Level Forge'
                : selectedLevelLocked
                ? `Requires Lv. ${selectedRecipe.requiredLevel}`
                : selectedRecipeLocked
                ? 'Discover Recipe First'
                : quantity > 1
                ? `Craft ${quantity}x ${selectedRecipe.name}`
                : `Craft ${selectedRecipe.name}`}
            </PixelButton>
            {canUseStash && selectedRecipe.orderTerms && (
              <PixelButton
                variant="secondary"
                size="lg"
                className="flex-shrink-0 px-4"
                disabled={isRecovering || isActivityLocked}
                onClick={() => setIsOrdering(true)}
              >
                Order
              </PixelButton>
            )}
          </div>
        </DockedActionBar>
      )}

      {isOrdering && orders && selectedRecipe?.orderTerms && (
        <CraftOrderWindow
          recipe={selectedRecipe}
          terms={selectedRecipe.orderTerms}
          offer={orders.offer}
          turns={orders.turns}
          guildTaxRate={guildTaxRate}
          availableSlots={availableSlots}
          destination={destination}
          onDestinationChange={setDestination}
          onOrder={orders.onOrder}
          onClose={() => setIsOrdering(false)}
        />
      )}
    </ScreenContainer>
  );
}

