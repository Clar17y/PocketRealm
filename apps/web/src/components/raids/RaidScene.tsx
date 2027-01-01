'use client';

import Image from 'next/image';
import { User } from 'lucide-react';
import type { CompanionData, CompanionRaidData, ExpeditionMobInfo, RaidMemberData } from '@pocketrealm/shared';
import { EffectPill, HpBar } from '@/components/common/combat';
import { monsterImageSrc, raidBackgroundSrc } from '@/lib/assets';
import { cn } from '@/lib/utils';
import { COMPANION_ROLES } from './companionRoles';

const LOW_SHARE = 0.25;

interface RaidSceneProps {
  raid: CompanionRaidData;
  companions: CompanionData[];
  targetId: string | null;
  healTargetId: string | null;
  /** Without them nobody can be chosen. */
  onSetTarget?: (mobId: string | null) => void;
  onSetHealTarget?: (memberId: string | null) => void;
}

/** Lies over a whole figure, so that the effects on it stay buttons of their own. */
function ChoiceButton({ label, isChosen, onToggle }: { label: string; isChosen: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={isChosen}
      onClick={onToggle}
      className="absolute inset-0 rounded"
    />
  );
}

/** Three stand side by side on a phone. More of them are smaller, so that the party below stays in sight. */
function getEnemySize(count: number): { width: string; picture: string } {
  if (count === 1) return { width: 'w-48', picture: 'size-44' };
  return { width: 'w-[31%] max-w-36', picture: count <= 3 ? 'size-24' : 'size-20 sm:size-24' };
}

function Enemy({ mob, count, isTarget, onToggle }: {
  mob: ExpeditionMobInfo;
  /** How many there are. */
  count: number;
  isTarget: boolean;
  onToggle?: () => void;
}) {
  const { width, picture } = getEnemySize(count);
  return (
    <div
      className={cn(
        'relative flex flex-col justify-end gap-1 rounded border p-1',
        width,
        isTarget ? 'border-[var(--rpg-gold)] bg-[var(--rpg-gold)]/20' : 'border-transparent',
      )}
    >
      <p className="text-center text-xs font-semibold leading-tight text-[var(--rpg-text-primary)] [text-shadow:0_1px_0_#000,0_0_4px_#000]">
        {mob.name}
      </p>
      <HpBar
        current={mob.hp}
        max={mob.maxHp}
        label="HP"
        color={mob.hp <= mob.maxHp * LOW_SHARE ? 'var(--rpg-red)' : 'var(--rpg-green-light)'}
      />
      <Image
        src={monsterImageSrc(mob.name)}
        alt=""
        width={128}
        height={128}
        className={cn('image-rendering-pixelated mx-auto object-contain object-bottom', picture)}
      />
      {onToggle && <ChoiceButton label={`Attack ${mob.name}`} isChosen={isTarget} onToggle={onToggle} />}
      {mob.activeEffects.length > 0 && (
        <div className="relative flex flex-wrap justify-center gap-1 *:rounded *:bg-black/70">
          {mob.activeEffects.map((effect, index) => <EffectPill key={index} effect={effect} isDebuff />)}
        </div>
      )}
    </div>
  );
}

function Bar({ share, color }: { share: number; color: string }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/70">
      <div className="h-full transition-all duration-300" style={{ width: `${share * 100}%`, backgroundColor: color }} />
    </div>
  );
}

function Member({ member, companion, isHealTarget, onToggle }: {
  member: RaidMemberData;
  /** Undefined for the player. */
  companion?: CompanionData;
  isHealTarget: boolean;
  onToggle?: () => void;
}) {
  const role = companion && COMPANION_ROLES[companion.role];
  const Icon = role?.Icon ?? User;
  const name = companion ? companion.name.split(' ')[0] : 'You';
  const hpShare = member.currentHp / member.maxHp;
  return (
    <div
      className={cn(
        'relative flex min-w-0 flex-col items-center gap-1 rounded border p-1',
        isHealTarget ? 'border-[var(--rpg-green-light)] bg-[var(--rpg-green-light)]/20' : 'border-transparent',
        member.isKnockedOut && 'opacity-50',
      )}
    >
      <Icon size={22} style={{ color: role?.color ?? 'var(--rpg-gold)' }} aria-hidden />
      <p className="w-full truncate text-center text-xs text-[var(--rpg-text-primary)]">{name}</p>
      <p className="text-center text-[10px] leading-none text-[var(--rpg-text-secondary)]">
        {member.isKnockedOut ? 'Down' : `${member.currentHp} HP`}
      </p>
      <Bar share={hpShare} color={hpShare <= LOW_SHARE ? 'var(--rpg-red)' : 'var(--rpg-green-light)'} />
      <Bar share={member.currentStamina / member.maxStamina} color="var(--color-teal-500)" />
      <Bar share={member.currentMana / member.maxMana} color="var(--rpg-blue-light)" />
      {onToggle && <ChoiceButton label={`Heal ${name}`} isChosen={isHealTarget} onToggle={onToggle} />}
    </div>
  );
}

/** The enemies in front of their lair, and the party below. */
export function RaidScene({ raid, companions, targetId, healTargetId, onSetTarget, onSetHealTarget }: RaidSceneProps) {
  const isBossRoom = raid.roomTypes[raid.currentRoom] === 'final_boss';
  return (
    <section aria-label="Fight" className="overflow-hidden rounded-lg border border-[var(--rpg-border)]">
      <div
        className="flex min-h-64 flex-wrap items-end justify-center gap-x-2 gap-y-1 bg-cover bg-center px-2 pb-3 pt-4"
        style={{
          backgroundImage: `linear-gradient(#0008, #0000 40%, #0006), url(${raidBackgroundSrc({ theme: raid.themeId, isBossRoom })})`,
        }}
      >
        {raid.mobs.map((mob) => (
          <Enemy
            key={mob.id}
            mob={mob}
            count={raid.mobs.length}
            isTarget={mob.id === targetId}
            onToggle={onSetTarget && (() => onSetTarget(mob.id === targetId ? null : mob.id))}
          />
        ))}
      </div>

      <div className="grid grid-cols-5 gap-1 border-t border-black/60 bg-[var(--rpg-surface)] p-2">
        {raid.party.map((member) => (
          <Member
            key={member.playerId}
            member={member}
            companion={companions.find(({ id }) => id === member.playerId)}
            isHealTarget={member.playerId === healTargetId}
            onToggle={onSetHealTarget
              && (() => onSetHealTarget(member.playerId === healTargetId ? null : member.playerId))}
          />
        ))}
      </div>
    </section>
  );
}
