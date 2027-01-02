import { DUNGEON_BONUSES, DUNGEON_CONSTANTS, formatEncounterMobDisplayName, mobBaseName } from '@pocketrealm/shared';
import type { DungeonBonusDefinition, DungeonBonusId, DungeonFloorView, DungeonRunView } from '@pocketrealm/shared';
import { PixelButton } from '@/components/PixelButton';
import { PixelCard } from '@/components/PixelCard';
import { XpGrantList } from '@/components/combat/XpGrantList';
import { HpBar, MobRolePill } from '@/components/common/combat';
import type { DungeonFightResponse } from '@/lib/api/dungeon';
import { monsterImageSrc } from '@/lib/assets';
import { DUNGEON_BONUS_COLORS, DUNGEON_BONUS_ICONS } from './dungeonBonusLook';
import { DungeonLoot } from './DungeonLoot';

interface DungeonChoiceProps {
  run: DungeonRunView;
  /** What the floor has given. Missing if the player comes back later. */
  result: DungeonFightResponse | null;
  disabled: boolean;
  onTake: (bonusId: DungeonBonusId) => void;
  onLeave: () => void;
}

/** After a floor: one of three bonuses and on to the next one, or home with the loot. */
export function DungeonChoice({ run, result, disabled, onTake, onLeave }: DungeonChoiceProps) {
  const { depth, player, bonuses, bonusOffer, nextFloor } = run;
  return (
    <>
      <PixelCard className="space-y-3">
        <h3 className="font-pixel text-sm text-[var(--rpg-green-light)]">Floor {depth} Cleared!</h3>
        {result && (
          <>
            <XpGrantList grants={result.skillXpGrants} />
            <DungeonLoot loot={result.found} empty="No loot on this floor." />
          </>
        )}
        <div>
          <p className="mb-1 text-xs text-[var(--rpg-text-secondary)]">After a short rest:</p>
          <div className="grid grid-cols-3 gap-1.5">
            <HpBar current={player.hp} max={player.maxHp} label="HP" color="var(--rpg-green-light)" />
            <HpBar current={player.stamina} max={player.maxStamina} label="STA" color="var(--color-teal-500)" />
            <HpBar current={player.mana} max={player.maxMana} label="MP" color="var(--rpg-blue-light)" />
          </div>
        </div>
      </PixelCard>

      <NextFloor floor={nextFloor} />

      <PixelCard>
        <h3 className="mb-2 font-almendra text-lg text-[var(--rpg-text-primary)]">Take one bonus and go on</h3>
        <div className="grid gap-2 md:grid-cols-3">
          {bonusOffer.map((bonusId) => (
            <BonusCard
              key={bonusId}
              bonusId={bonusId}
              taken={bonuses.filter((id) => id === bonusId).length}
              disabled={disabled}
              onTake={() => onTake(bonusId)}
            />
          ))}
        </div>
      </PixelCard>

      <PixelButton variant="secondary" className="w-full" disabled={disabled} onClick={onLeave}>
        Leave with Your Loot
      </PixelButton>
    </>
  );
}

function NextFloor({ floor: { floor, mobFamilyName, mobs, turnCost } }: { floor: DungeonFloorView }) {
  return (
    <PixelCard>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h3 className="font-pixel text-xs text-[var(--rpg-gold)]">Next: Floor {floor}</h3>
        <span className="text-xs text-[var(--rpg-text-secondary)]">{mobFamilyName}, {turnCost} turns</span>
      </div>
      <ul className="mt-2 flex justify-around gap-2">
        {mobs.map((mob) => (
          <li key={mob.mobId} className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center text-xs leading-tight text-[var(--rpg-text-primary)]">
            <img src={monsterImageSrc(mobBaseName(mob), mob.prefix)} alt="" className="size-14 image-rendering-pixelated" />
            {formatEncounterMobDisplayName(mob, { includeRole: false })}
            <MobRolePill role={mob.role} />
          </li>
        ))}
      </ul>
    </PixelCard>
  );
}

interface BonusCardProps {
  bonusId: DungeonBonusId;
  /** How often the player has it already */
  taken: number;
  disabled: boolean;
  onTake: () => void;
}

function BonusCard({ bonusId, taken, disabled, onTake }: BonusCardProps) {
  const { kind, name, description, effect }: DungeonBonusDefinition = DUNGEON_BONUSES[bonusId];
  const Icon = DUNGEON_BONUS_ICONS[bonusId];
  const color = DUNGEON_BONUS_COLORS[kind];
  const addsPercent = Math.round(100 * DUNGEON_CONSTANTS.REPEATED_BONUS_SHARE ** taken);
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onTake}
      className="flex items-center gap-3 rounded-lg border border-[var(--rpg-border)] bg-[var(--rpg-surface-light)] p-3 text-left transition-all hover:border-[var(--rpg-gold)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
    >
      <Icon size={28} aria-hidden className={`shrink-0 ${color}`} />
      <span className="text-sm leading-snug text-[var(--rpg-text-primary)]">
        <strong className={`block text-base ${color}`}>{name}</strong>
        {description}
        {/* What heals at once works in full every time */}
        {taken > 0 && !effect.healPercent && (
          <span className="text-[var(--rpg-text-secondary)]">
            {' '}You have it {taken === 1 ? 'once' : `${taken} times`}, so this one adds only {addsPercent}% of that.
          </span>
        )}
      </span>
    </button>
  );
}
