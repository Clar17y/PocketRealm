'use client';

import Image from 'next/image';
import { EXPEDITION_CONSTANTS, getExpeditionLevelRequirement } from '@pocketrealm/shared';
import type { CompanionData, CompanionRaidOverview, CompanionRaidTheme } from '@pocketrealm/shared';
import { BASE_ACTION_DEFINITIONS } from '@pocketrealm/shared/constants/combatActionDefinitions';
import { EXPEDITION_THEMES_BY_ID } from '@pocketrealm/shared/constants/expeditionDefinitions';
import { PixelButton } from '@/components/PixelButton';
import { PixelCard } from '@/components/PixelCard';
import { HeroFigure } from '@/components/combat/HeroFigure';
import { MoveImage } from '@/components/combat/MoveImage';
import { DockedActionBar } from '@/components/common/DockedActionBar';
import { useGameNumbers } from '@/hooks/useGameNumbers';
import { monsterImageSrc, raidBackgroundSrc } from '@/lib/assets';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { companionGear } from './companionGear.constants';
import { COMPANION_ROLES } from './companionRoles';

const { MAX_COMPANIONS } = EXPEDITION_CONSTANTS;

const CHOICE = 'rounded-lg border text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50';
const CHOSEN = 'border-[var(--rpg-gold)] bg-[var(--rpg-gold)]/10';
const NOT_CHOSEN = 'border-[var(--rpg-border)] bg-[var(--rpg-surface)] enabled:hover:border-[var(--rpg-text-secondary)]';

interface RaidLobbyProps {
  overview: CompanionRaidOverview;
  /** Undefined while every raid is closed. */
  themeId: string | undefined;
  hiredIds: string[];
  characterLevel: number;
  gold: number;
  turns: number;
  isRecovering: boolean;
  isBusy: boolean;
  onSelectTheme: (themeId: string) => void;
  onHire: (companionIds: string[]) => void;
  onStart: () => void;
}

function describeTheme({ opensAt, timesCompleted }: CompanionRaidTheme): string | null {
  if (opensAt) {
    const date = new Date(opensAt).toLocaleString('en-US', {
      weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
    });
    return `Opens again ${date}`;
  }
  if (timesCompleted === 0) return null;
  return timesCompleted === 1 ? 'Won once' : `Won ${timesCompleted} times`;
}

function ThemeCard({ theme, isChosen, onSelect }: {
  theme: CompanionRaidTheme;
  isChosen: boolean;
  onSelect: () => void;
}) {
  const definition = EXPEDITION_THEMES_BY_ID.get(theme.id);
  if (!definition) return null;

  const boss = definition.finalBoss.mob.name;
  const note = describeTheme(theme);
  return (
    <button
      type="button"
      aria-pressed={isChosen}
      disabled={theme.opensAt !== null}
      onClick={onSelect}
      className={cn(CHOICE, 'flex flex-col overflow-hidden', isChosen ? CHOSEN : NOT_CHOSEN)}
    >
      <div className="relative h-24 w-full">
        <Image
          src={raidBackgroundSrc({ theme: theme.id, isBossRoom: false })}
          alt=""
          fill
          sizes="(min-width: 1024px) 16rem, 50vw"
          className="object-cover"
        />
        <Image
          src={monsterImageSrc(boss)}
          alt=""
          width={80}
          height={80}
          className="image-rendering-pixelated absolute bottom-1 right-1 size-20 object-contain object-bottom"
        />
      </div>
      <div className="p-2">
        <p className="text-sm font-bold text-[var(--rpg-text-primary)]">{definition.name}</p>
        <p className="text-xs text-[var(--rpg-text-secondary)]">{boss}</p>
        {note && <p className="text-xs text-[var(--rpg-gold)]">{note}</p>}
      </div>
    </button>
  );
}

function CompanionCard({ companion, isHired, isFull, onToggle }: {
  companion: CompanionData;
  isHired: boolean;
  isFull: boolean;
  onToggle: () => void;
}) {
  const { label, color, Icon } = COMPANION_ROLES[companion.role];
  const gear = companionGear(companion.id, companion.role);
  return (
    <button
      type="button"
      aria-pressed={isHired}
      aria-label={`${isHired ? 'Dismiss' : 'Hire'} ${companion.name}`}
      disabled={isFull && !isHired}
      onClick={onToggle}
      className={cn(CHOICE, 'flex items-start gap-4 p-3', isHired ? CHOSEN : NOT_CHOSEN)}
    >
      <div className="relative mt-4 size-16 shrink-0"><HeroFigure gear={gear} pose="stand" /></div>
      <div className="min-w-0 flex-1 space-y-1 text-xs text-[var(--rpg-text-secondary)]">
        <div className="flex items-center gap-1">
          <Icon size={16} className="shrink-0" style={{ color }} aria-hidden />
          <span className="flex-1 text-sm font-bold text-[var(--rpg-text-primary)]">{companion.name}</span>
          <span className="whitespace-nowrap text-[var(--rpg-gold)]">{formatNumber(companion.price)} gold</span>
        </div>
        <p>
          <span style={{ color }}>{label}.</span> {companion.description}
        </p>
        <p>
          {companion.hp} HP, {companion.damageMin} to {companion.damageMax} {companion.damageType} damage,{' '}
          {companion.defence} defence, {companion.magicDefence} magic defence
        </p>
        <p className="flex flex-wrap gap-x-3 gap-y-1">
          {[...new Set(companion.actions)].map((id) => (
            <span key={id} className="flex items-center gap-1">
              <MoveImage actionId={id} gear={gear} className="size-5" />
              {BASE_ACTION_DEFINITIONS[id]?.name ?? id}
            </span>
          ))}
        </p>
      </div>
    </button>
  );
}

/** Where a player chooses the raid and who comes along. */
export function RaidLobby({
  overview, themeId, hiredIds, characterLevel, gold, turns, isRecovering, isBusy, onSelectTheme, onHire, onStart,
}: RaidLobbyProps) {
  const numbers = useGameNumbers();
  const turnCost = numbers['EXPEDITION_CONSTANTS.SIGNUP_TURN_COST'];
  const tier = EXPEDITION_THEMES_BY_ID.get(themeId ?? '')?.tier ?? 1;
  const requiredLevel = getExpeditionLevelRequirement(numbers, tier);
  const price = overview.companions.reduce((sum, { id, price: own }) => (hiredIds.includes(id) ? sum + own : sum), 0);
  const isFull = hiredIds.length >= MAX_COMPANIONS;

  let obstacle: string | null = null;
  if (!themeId) obstacle = 'All raids are closed';
  else if (characterLevel < requiredLevel) obstacle = `Level ${requiredLevel} required`;
  else if (isRecovering) obstacle = 'Recover first';
  else if (gold < price) obstacle = 'Not enough gold';
  else if (turns < turnCost) obstacle = 'Not enough turns';

  return (
    <>
      <PixelCard>
        <h2 className="mb-1 text-sm font-bold text-[var(--rpg-text-primary)]">Raids for one player</h2>
        <p className="text-xs text-[var(--rpg-text-secondary)]">
          Hire companions and take on the raids of the guild expeditions without a guild. Nobody has to wait for the
          next round, and you can leave and go on later. Each raid opens once a week, and all four together pay about as
          many tokens as one guild expedition.
        </p>
      </PixelCard>

      <section aria-label="Raids" className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {overview.themes.map((theme) => (
          <ThemeCard
            key={theme.id}
            theme={theme}
            isChosen={theme.id === themeId}
            onSelect={() => onSelectTheme(theme.id)}
          />
        ))}
      </section>

      <section aria-label="Companions" className="space-y-2">
        <h3 className="text-sm font-bold text-[var(--rpg-text-primary)]">
          Companions ({hiredIds.length}/{MAX_COMPANIONS})
        </h3>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {overview.companions.map((companion) => {
            const isHired = hiredIds.includes(companion.id);
            return (
              <CompanionCard
                key={companion.id}
                companion={companion}
                isHired={isHired}
                isFull={isFull}
                onToggle={() => onHire(isHired
                  ? hiredIds.filter((id) => id !== companion.id)
                  : [...hiredIds, companion.id])}
              />
            );
          })}
        </div>
      </section>

      <DockedActionBar className="flex items-center justify-between gap-3">
        <div className="text-xs text-[var(--rpg-text-secondary)]">
          <p className="text-sm text-[var(--rpg-gold)]">
            {formatNumber(price)} gold, {formatNumber(turnCost)} turns
          </p>
          {!isFull && <p>The enemies are made for five. There is room for {MAX_COMPANIONS - hiredIds.length} more.</p>}
        </div>
        <PixelButton onClick={onStart} disabled={isBusy || obstacle !== null} className="shrink-0">
          {obstacle ?? (isBusy ? 'Starting...' : 'Start')}
        </PixelButton>
      </DockedActionBar>
    </>
  );
}
