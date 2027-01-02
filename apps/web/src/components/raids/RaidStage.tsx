'use client';

import { useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { User } from 'lucide-react';
import type {
  CompanionData,
  CompanionRaidData,
  CompanionRole,
  ExpeditionMobInfo,
  RaidMemberData,
  WornGear,
} from '@pocketrealm/shared';
import { EXPEDITION_THEMES_BY_ID } from '@pocketrealm/shared/constants/expeditionDefinitions';
import { lookOf } from '@/components/combat/animations/looks';
import { weaponKind } from '@/components/combat/animations/moveLooks';
import { RAID_ROUND_MS, timeBeat, type TimedBeat } from '@/components/combat/beatTiming';
import { beatsOfRounds, STAGE_HERO, stageAlly, type StageMove, type StageWarning } from '@/components/combat/fightStageUtils';
import { afterRun } from '@/components/combat/figureMotion';
import { useHeroGear } from '@/components/combat/HeroFigure';
import { StageEffects } from '@/components/combat/StageEffects';
import { StageFigure } from '@/components/combat/StageFigure';
import { StageBackdrop, StageFrame } from '@/components/combat/StageFrame';
import { usePlayedBeats } from '@/components/combat/usePlayedBeats';
import { useStageHealth } from '@/components/combat/useStageHealth';
import { HpBar } from '@/components/common/combat';
import { monsterImageSrc, raidBackgroundSrc } from '@/lib/assets';
import { cn } from '@/lib/utils';
import { companionGear } from './companionGear.constants';
import { COMPANION_ROLES } from './companionRoles';
import { enemyPlaces, PARTY_PLACES, SCENE, usePlaces, type Place } from './raidPlaces';

const LOW_SHARE = 0.25;
/** In art pixels */
const FIGURE_SIZE = 64;
const BOSS_SIZE = 128;

interface RaidStageProps {
  raid: CompanionRaidData;
  companions: CompanionData[];
  /** Lets the last round play. Otherwise everybody just stands there. */
  isPlayed: boolean;
  /** Below 1 the figures move faster. */
  pace: number;
  /** The attacks that the enemies have announced */
  warnings: readonly (StageWarning & { mobId: string })[];
  header: ReactNode;
  caption: ReactNode;
  targetId: string | null;
  healTargetId: string | null;
  /** Without them nobody can be chosen. */
  onSetTarget?: (mobId: string | null) => void;
  onSetHealTarget?: (memberId: string | null) => void;
}

interface Fighter {
  /** On the stage */
  id: string;
  member: RaidMemberData;
  name: string;
  /** Undefined for the player */
  role?: CompanionRole;
  gear: WornGear;
}

function px(count: number): string {
  return `calc(var(--px) * ${count})`;
}

function boxAt(side: 'left' | 'right', { inset, feet }: Place, size: number): CSSProperties {
  return { [side]: px(inset), top: px(feet - size), width: px(size), height: px(size) };
}

function isAtEdge({ inset }: Place): boolean {
  return inset < FIGURE_SIZE / 2;
}

function healthColour(share: number): string {
  return share <= LOW_SHARE ? 'var(--rpg-red)' : 'var(--rpg-green-light)';
}

/** Those who are hit most come first. */
function rankOf({ role, gear }: Fighter): number {
  if (role === 'tank') return 0;
  if (role === 'healer') return 3;
  return ['bow', 'crossbow', 'staff'].includes(weaponKind(gear.main_hand)) ? 2 : 1;
}

function Bar({ share, color }: { share: number; color: string }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/70">
      <div className="h-full transition-all duration-300" style={{ width: `${share * 100}%`, backgroundColor: color }} />
    </div>
  );
}

/** Lies on the ground around somebody who was chosen. */
function Ring({ className }: { className: string }) {
  return <div className={cn('absolute inset-x-[6%] -bottom-[3%] h-[20%] rounded-[50%] border-2', className)} />;
}

interface EnemyProps {
  mob: ExpeditionMobInfo;
  /** What the stage shows by now */
  hp: number;
  place: Place;
  isBoss: boolean;
  /** Has no room for a name, because others stand close by. */
  isCrowded: boolean;
  isTarget: boolean;
  warning?: StageWarning;
  beats: TimedBeat[];
  pace: number;
  onToggle?: () => void;
}

function Enemy({ mob, hp, place, isBoss, isCrowded, isTarget, warning, beats, pace, onToggle }: EnemyProps) {
  // Whoever comes in the middle of a fight was called, and appears when that call is heard.
  const [appearsAfterMs] = useState(
    (beats.at(-1)?.moves.find(({ actionId }) => actionId === 'boss_summon_adds')?.landsAt ?? 0) * pace,
  );
  const isFallen = hp <= 0;
  const share = hp / mob.maxHp;
  return (
    <div
      className="stage-appear absolute"
      style={{
        ...boxAt('right', place, isBoss ? BOSS_SIZE : FIGURE_SIZE),
        animationDelay: `${appearsAfterMs}ms`,
      }}
    >
      {isTarget && !isFallen && <Ring className="border-[var(--rpg-gold)]" />}
      <div
        className={cn(
          'absolute z-[16] transition-opacity duration-500',
          isCrowded ? 'inset-x-1/4 top-[10%]' : 'inset-x-0 bottom-full',
          isFallen && 'opacity-0 delay-200',
        )}
      >
        {isCrowded ? <Bar share={share} color={healthColour(share)} /> : (
          <>
            <p
              className={cn(
                'truncate text-center text-xs font-semibold leading-tight [text-shadow:0_1px_0_#000,0_0_4px_#000]',
                isTarget ? 'text-[var(--rpg-gold)]' : 'text-[var(--rpg-text-primary)]',
              )}
            >
              {mob.name}
            </p>
            <HpBar current={hp} max={mob.maxHp} label="HP" color={healthColour(share)} />
          </>
        )}
      </div>
      <StageFigure
        id={mob.id}
        imageSrc={monsterImageSrc(mob.name)}
        beats={beats}
        pace={pace}
        isDuel={false}
        effects={mob.activeEffects}
        isFallen={isFallen}
        warning={warning}
        isLast={isAtEdge(place)}
        edge={isAtEdge(place) && !isBoss ? 'right' : undefined}
        hasSmallNumbers
        className="size-full"
      />
      {onToggle && mob.hp > 0 && (
        <button
          type="button"
          aria-label={`Attack ${mob.name}`}
          aria-pressed={isTarget}
          onClick={onToggle}
          className="absolute inset-x-0 -top-7 bottom-0 z-20 rounded"
        />
      )}
    </div>
  );
}

function MemberTile({ fighter: { member, name, role }, hp, isHealTarget, onToggle }: {
  fighter: Fighter;
  hp: number;
  isHealTarget: boolean;
  onToggle?: () => void;
}) {
  const { Icon, color } = role ? COMPANION_ROLES[role] : { Icon: User, color: 'var(--rpg-gold)' };
  const share = hp / member.maxHp;
  return (
    <div
      className={cn(
        'relative min-w-0 flex-1 space-y-1 rounded border px-0.5 py-1',
        isHealTarget ? 'border-[var(--rpg-green-light)] bg-[var(--rpg-green-light)]/20' : 'border-transparent',
        hp <= 0 && 'opacity-50',
      )}
    >
      <p className="flex items-center justify-center gap-0.5 text-xs leading-tight text-[var(--rpg-text-primary)]">
        <Icon size={14} className="shrink-0" style={{ color }} aria-hidden />
        <span className="truncate">{name}</span>
      </p>
      <p className="text-center text-[10px] leading-none text-[var(--rpg-text-secondary)]">{hp > 0 ? `${hp} HP` : 'Down'}</p>
      <Bar share={share} color={healthColour(share)} />
      <Bar share={member.currentStamina / member.maxStamina} color="var(--color-teal-500)" />
      <Bar share={member.currentMana / member.maxMana} color="var(--rpg-blue-light)" />
      {onToggle && (
        <button
          type="button"
          aria-label={`Heal ${name}`}
          aria-pressed={isHealTarget}
          onClick={onToggle}
          className="absolute inset-0 rounded"
        />
      )}
    </div>
  );
}

/** A room of a raid: the party on the left, the enemies on the right, and below how everybody in the party is. */
export function RaidStage({
  raid, companions, isPlayed, pace, warnings, header, caption, targetId, healTargetId, onSetTarget, onSetHealTarget,
}: RaidStageProps) {
  const heroGear = useHeroGear();
  const [player] = raid.party;
  const figureOf = (playerId: string) => (playerId === player.playerId ? STAGE_HERO : stageAlly(playerId));
  const party = raid.party.map((member): Fighter => {
    const id = figureOf(member.playerId);
    if (id === STAGE_HERO) return { id, member, name: 'You', gear: heroGear };
    const { role = 'damage' } = companions.find((companion) => companion.id === member.playerId) ?? {};
    const [name] = (member.username ?? member.playerId).split(' ');
    return { id, member, name, role, gear: companionGear(member.playerId, role) };
  });

  const isBossRoom = raid.roomTypes[raid.currentRoom] === 'final_boss';
  const bossName = EXPEDITION_THEMES_BY_ID.get(raid.themeId)?.finalBoss.mob.name;
  const [firstCount] = useState(raid.mobs.length);
  const places = enemyPlaces(isBossRoom, firstCount);
  const placeNumbers = usePlaces(raid.mobs.map(({ id }) => id));

  // Whoever stands further down stands in front of the others, and so has to come later.
  const lineup = [...party].sort((one, other) => rankOf(one) - rankOf(other))
    .map((fighter, index) => ({ ...fighter, place: PARTY_PLACES[index % PARTY_PLACES.length] }))
    .sort((one, other) => one.place.feet - other.place.feet);
  const enemies = raid.mobs
    .map((mob) => ({ mob, place: places[(placeNumbers.get(mob.id) ?? 0) % places.length] }))
    .sort((one, other) => one.place.feet - other.place.feet);

  const lookOfMove = (move: StageMove) => {
    const fighter = party.find(({ id }) => id === move.by);
    if (!fighter) return lookOf(move, { name: raid.mobs.find(({ id }) => id === move.by)?.name ?? '' });
    const look = lookOf(move, fighter);
    return move.isSecondHit ? look : afterRun(look);
  };
  const beats = usePlayedBeats(beatsOfRounds(isPlayed ? raid.roundLogs : [], figureOf))
    .map((beat) => timeBeat(beat, lookOfMove, RAID_ROUND_MS));
  const beat = beats.at(-1);
  const healthOf = useStageHealth(
    [...party.map(({ id, member }) => ({ id, hp: member.currentHp })), ...raid.mobs],
    beat,
    pace,
  );
  const toggleHealTarget = (id: string) => onSetHealTarget && (() => onSetHealTarget(id === healTargetId ? null : id));

  return (
    <StageFrame header={header} caption={caption}>
      <div className="relative">
        {/* The ground begins in the lower half of these tall pictures. A wide stage shows less of their height. */}
        <StageBackdrop
          src={raidBackgroundSrc({ theme: raid.themeId, isBossRoom })}
          className="bg-[center_95%] @2xl:bg-[center_72%]"
        />
        <div
          className="relative mx-auto [--px:min(1.5px,100cqw/237)] @2xl:[--px:2px]"
          style={{ height: px(SCENE.height), maxWidth: px(SCENE.width) }}
        >
          {enemies.map(({ mob, place }) => (
            <Enemy
              key={mob.id}
              mob={mob}
              hp={healthOf(mob.id)}
              place={place}
              isBoss={mob.name === bossName}
              isCrowded={isBossRoom && mob.name !== bossName}
              isTarget={mob.id === targetId}
              warning={warnings.find(({ mobId }) => mobId === mob.id)}
              beats={beats}
              pace={pace}
              onToggle={onSetTarget && (() => onSetTarget(mob.id === targetId ? null : mob.id))}
            />
          ))}

          {lineup.map(({ id, member: { playerId }, gear, place }) => (
            <div key={id} className="absolute" style={boxAt('left', place, FIGURE_SIZE)}>
              {playerId === healTargetId && <Ring className="border-[var(--rpg-green-light)]" />}
              <StageFigure
                id={id}
                gear={gear}
                beats={beats}
                pace={pace}
                isDuel={false}
                isFallen={healthOf(id) <= 0}
                edge={isAtEdge(place) ? 'left' : undefined}
                hasSmallNumbers
                className="size-full"
              />
              {/* The same as the tile below, for those who tap the figure itself. */}
              {onSetHealTarget && (
                <button
                  type="button"
                  aria-hidden
                  tabIndex={-1}
                  onClick={toggleHealTarget(playerId)}
                  className="absolute inset-y-0 left-[18%] z-20 w-3/5"
                />
              )}
            </div>
          ))}
        </div>
        <StageEffects beat={beat} pace={pace} isDuel={false} />
      </div>

      <div className="flex gap-1 border-t border-black/60 bg-[var(--rpg-surface)]/90 p-1">
        {party.map((fighter) => (
          <MemberTile
            key={fighter.id}
            fighter={fighter}
            hp={healthOf(fighter.id)}
            isHealTarget={fighter.member.playerId === healTargetId}
            onToggle={toggleHealTarget(fighter.member.playerId)}
          />
        ))}
      </div>
    </StageFrame>
  );
}
