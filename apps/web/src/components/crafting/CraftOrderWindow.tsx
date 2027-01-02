'use client';

import { useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import {
  CRAFTING_CONSTANTS,
  type CraftDestination,
  type CraftOrderEnd,
  type CraftOrderOffer,
  type CraftOrderRarity,
} from '@pocketrealm/shared';
import { estimateCraftOrder, getCraftOrderSlots, type CraftOrderTerms } from '@pocketrealm/game-engine';
import { PixelButton } from '@/components/PixelButton';
import { ChoiceRow } from '@/components/common/ChoiceRow';
import { ItemIcon } from '@/components/common/ItemIcon';
import { ModalOverlay } from '@/components/common/ModalOverlay';
import { Stepper } from '@/components/common/Stepper';
import { useAsyncAction } from '@/hooks/useAsyncAction';
import type { ApiResponse, CraftOrderRequest, CraftOrderResponse } from '@/lib/api';
import { countForgings, countPieces, formatChance, getOrderLimits, RARITIES_FROM_TOP } from '@/lib/craftOrders';
import { formatNumber } from '@/lib/format';
import { RARITY_COLORS } from '@/lib/rarity';
import { formatStats } from '@/lib/statFormat';
import { effectiveTurns, inflateCost } from '@/lib/taxCalc';

/** Nine in ten orders are done by then */
const DEFAULT_LIMIT = 2;

const DESTINATIONS = [
  { value: 'inventory' as const, label: 'Backpack' },
  { value: 'stash' as const, label: 'Stash' },
];

const QUALITIES = CRAFTING_CONSTANTS.ORDER_RARITIES.map((rarity) => ({
  value: rarity,
  label: rarity.charAt(0).toUpperCase() + rarity.slice(1),
}));

const END_TEXT: Record<CraftOrderEnd, string> = {
  done: '',
  limit: 'The order reached its limit.',
  materials: 'The materials are used up.',
  turns: 'Your turns are used up.',
};

const numberClass = 'py-1 pl-2 text-right font-pixel text-[10px] font-normal text-[var(--rpg-text-primary)]';
const headClass = 'pl-2 text-right font-normal';

interface CraftOrderWindowProps {
  recipe: {
    id: string;
    name: string;
    imageSrc?: string;
    materials: Array<{ name: string; imageSrc?: string; required: number; owned: number }>;
  };
  terms: Omit<CraftOrderTerms, 'rarity'>;
  offer: CraftOrderOffer;
  turns: number;
  guildTaxRate: number;
  availableSlots: number;
  destination: CraftDestination;
  onDestinationChange: (destination: CraftDestination) => void;
  onOrder: (order: CraftOrderRequest) => Promise<ApiResponse<CraftOrderResponse>>;
  onClose: () => void;
}

/** Orders pieces of a quality, which are crafted and forged until they are done. Then it shows what came out. */
export function CraftOrderWindow(props: CraftOrderWindowProps) {
  const { recipe, destination, onOrder, onClose } = props;
  const [result, setResult] = useState<CraftOrderResponse | null>(null);
  const { run, loading, error } = useAsyncAction();

  return (
    <ModalOverlay onClose={loading ? undefined : onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Order ${recipe.name}`}
        className="max-h-[90vh] w-full max-w-md space-y-3 overflow-y-auto rounded-lg border border-[var(--rpg-gold)] bg-[var(--rpg-surface)] p-4 shadow-2xl"
      >
        <div className="flex items-center gap-3">
          <ItemIcon imageSrc={recipe.imageSrc} name="" size="lg" />
          <h2 className="min-w-0 flex-1 font-almendra text-xl font-bold leading-tight text-[var(--rpg-gold)]">{recipe.name}</h2>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            aria-label="Close"
            className="p-1 text-[var(--rpg-text-secondary)] hover:text-[var(--rpg-text-primary)]"
          >
            <X size={20} />
          </button>
        </div>
        {/* The form stays, so that "Order again" finds the choices of the last order. */}
        <div className={result ? 'hidden' : 'space-y-3'}>
          <OrderForm {...props} error={error} isBusy={loading} onSubmit={(order) => void run(() => onOrder(order), setResult)} />
        </div>
        {result && <OrderResult result={result} destination={destination} onRepeat={() => setResult(null)} onClose={onClose} />}
      </div>
    </ModalOverlay>
  );
}

function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <div className="text-sm font-semibold text-[var(--rpg-text-primary)]">{label}</div>
      {children}
    </div>
  );
}

interface OrderFormProps extends Omit<CraftOrderWindowProps, 'onOrder' | 'onClose'> {
  error: string | null;
  isBusy: boolean;
  onSubmit: (order: CraftOrderRequest) => void;
}

function OrderForm({
  recipe, terms, offer, turns, guildTaxRate, availableSlots, destination, onDestinationChange, error, isBusy, onSubmit,
}: OrderFormProps) {
  const [rarity, setRarity] = useState<CraftOrderRarity>('epic');
  const [pieces, setPieces] = useState(1);
  const [limitIndex, setLimitIndex] = useState(DEFAULT_LIMIT);

  const perPiece = estimateCraftOrder({ ...terms, rarity });
  const turnsPerCraft = perPiece.turns / perPiece.crafts;
  const craftsInStock = Math.min(...recipe.materials.map(({ owned, required }) => Math.floor(owned / required)));
  // What the forge will cost is only an average, so an order can begin with the turns for a single craft
  const spendableTurns = effectiveTurns(turns, guildTaxRate);
  const craftsInTurns = spendableTurns < terms.craftTurns ? 0 : Math.max(1, Math.floor(spendableTurns / turnsPerCraft));
  const limits = getOrderLimits(perPiece.crafts, pieces, Math.min(offer.maxCrafts, craftsInStock, craftsInTurns));
  const chosen = Math.min(limitIndex, limits.length - 1);
  const mostCrafts = limits[chosen]?.crafts ?? 0;

  const slots = getCraftOrderSlots(rarity, pieces);
  let obstacle: string | null = null;
  if (craftsInStock < 1) obstacle = 'Missing materials';
  else if (mostCrafts < 1) obstacle = 'Not enough turns';
  else if (destination === 'inventory' && availableSlots < slots) obstacle = `Needs ${slots} free backpack slots`;

  const costs = [
    { name: 'Crafts', perCraft: 1, owned: craftsInStock },
    ...recipe.materials.map(({ name, required, owned }) => ({ name, perCraft: required, owned })),
  ];
  const getTurns = (crafts: number) => formatNumber(inflateCost(Math.round(crafts * turnsPerCraft), guildTaxRate));
  const average = Math.round(pieces * perPiece.crafts);

  return (
    <>
      <p className="text-sm leading-snug text-[var(--rpg-text-secondary)]">
        You craft and forge until it is done. The pieces you already have stay untouched.
      </p>
      <ChoiceRow label="Quality" choices={QUALITIES} value={rarity} onChange={setRarity} />
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-[var(--rpg-text-primary)]">Pieces</span>
        <Stepper label="pieces" value={pieces} max={offer.maxPieces} onChange={setPieces} />
      </div>
      {limits.length > 0 && (
        <Labeled label={`Craft at most (chance to get ${pieces > 1 ? `all ${pieces}` : 'it'})`}>
          <ChoiceRow
            label="Craft at most"
            choices={limits.map(({ crafts, chance }, index) => ({ value: index, label: formatNumber(crafts), detail: formatChance(chance) }))}
            value={chosen}
            onChange={setLimitIndex}
          />
        </Labeled>
      )}
      <table className="w-full table-fixed text-xs text-[var(--rpg-text-secondary)]">
        <thead>
          <tr>
            <th className="w-[34%]"><span className="sr-only">Cost</span></th>
            <th className={headClass}>On average</th>
            <th className={headClass}>At most</th>
            <th className={headClass}>You have</th>
          </tr>
        </thead>
        <tbody>
          {costs.map(({ name, perCraft, owned }) => (
            <tr key={name} className="border-t border-[var(--rpg-border)]">
              <th className="truncate text-left font-normal">{name}</th>
              <td className={numberClass}>{formatNumber(average * perCraft)}</td>
              <td className={numberClass}>{formatNumber(mostCrafts * perCraft)}</td>
              <td className={numberClass}>{formatNumber(owned)}</td>
            </tr>
          ))}
          <tr className="border-t border-[var(--rpg-border)]">
            <th className="text-left font-normal">Turns (about)</th>
            <td className={numberClass}>{getTurns(average)}</td>
            <td className={numberClass}>{getTurns(mostCrafts)}</td>
            <td className={numberClass}>{formatNumber(turns)}</td>
          </tr>
        </tbody>
      </table>
      <ChoiceRow label="Put it into" choices={DESTINATIONS} value={destination} onChange={onDestinationChange} />
      {error && <p role="alert" className="text-sm text-[var(--rpg-red)]">{error}</p>}
      <PixelButton
        variant="gold"
        className="w-full"
        disabled={isBusy || obstacle !== null}
        onClick={() => onSubmit({ recipeId: recipe.id, rarity, pieces, maxCrafts: mostCrafts, destination })}
      >
        {isBusy ? 'Crafting and forging…' : obstacle ??`Order ${pieces > 1 ? `${pieces} ` : ''}${rarity}`}
      </PixelButton>
    </>
  );
}

interface OrderResultProps {
  result: CraftOrderResponse;
  destination: CraftDestination;
  onRepeat: () => void;
  onClose: () => void;
}

function OrderResult({ result, destination, onRepeat, onClose }: OrderResultProps) {
  const { order, crafted, craftedItemDetails, turns } = result;
  const place = destination === 'stash' ? 'stash' : 'backpack';
  const whereabouts = craftedItemDetails.length === 0
    ? 'Nothing is left of it.'
    : `${craftedItemDetails.length === 1 ? 'The piece is' : 'The pieces are'} in your ${place}.`;
  const rows = RARITIES_FROM_TOP
    .map((rarity) => ({
      rarity,
      counts: [order.crafted[rarity], order.forged[rarity], order.worked[rarity], countPieces(craftedItemDetails, rarity)],
    }))
    .filter(({ counts }) => counts.some(Boolean));

  return (
    <>
      <div aria-live="polite">
        <h3 className="font-semibold text-[var(--rpg-text-primary)]">
          {order.finished} of {order.pieces} {order.rarity} done
        </h3>
        <p className="text-sm leading-snug text-[var(--rpg-text-secondary)]">
          {END_TEXT[order.end]} {formatNumber(crafted.quantity)} crafts and {formatNumber(countForgings(order))} forgings
          took {formatNumber(turns.spent)} turns. {whereabouts}
        </p>
      </div>
      {order.finished > 0 && (
        <ul className="space-y-1 text-sm leading-snug text-[var(--rpg-text-primary)]">
          {craftedItemDetails.slice(0, order.finished).map(({ id, rarity, bonusStats }) => (
            <li key={id}>
              <span className="font-semibold capitalize" style={{ color: RARITY_COLORS[rarity] }}>{rarity}</span>{' '}
              {formatStats(bonusStats)}
            </li>
          ))}
        </ul>
      )}
      <table className="w-full table-fixed text-xs text-[var(--rpg-text-secondary)]">
        <thead>
          <tr>
            <th className="w-[28%]"><span className="sr-only">Quality</span></th>
            {['Crafted', 'Forged', 'Worked', 'Now'].map((head) => <th key={head} className={headClass}>{head}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ rarity, counts }) => (
            <tr key={rarity} className="border-t border-[var(--rpg-border)]">
              <th className="text-left font-semibold capitalize" style={{ color: RARITY_COLORS[rarity] }}>{rarity}</th>
              {counts.map((count, index) => <td key={index} className={numberClass}>{formatNumber(count ?? 0)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex gap-2">
        <PixelButton variant="secondary" className="flex-1" onClick={onRepeat}>Order again</PixelButton>
        <PixelButton variant="gold" className="flex-1" onClick={onClose}>Close</PixelButton>
      </div>
    </>
  );
}
