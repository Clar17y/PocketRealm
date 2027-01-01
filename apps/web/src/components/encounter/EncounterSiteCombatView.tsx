'use client';

import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { PixelCard } from '@/components/PixelCard';
import { PixelButton } from '@/components/PixelButton';
import { CopyButton } from '@/components/common/CopyButton';
import {
  RoomProgressBar,
  CombatActionButtons,
  TemplateQuickSwitch,
  CombatRoundLog,
} from '@/components/common/combat';
import { FirstVisitHowTo } from '@/components/common/FirstVisitHowTo';
import { FightStage } from '@/components/combat/FightStage';
import { beatOfRound } from '@/components/combat/fightStageUtils';
import { CLEAR_OF_BARS, useFightInView } from '@/hooks/useFightInView';
import { monsterImageSrc, zoneImageSrc } from '@/lib/assets';
import { formatEncounterSiteShareText } from '@/lib/combatShare';
import type {
  EncounterAutoResolveResponse,
  EncounterStartRoomResponse,
  EncounterManualRoundResponse,
  EncounterRoundSnapshot,
  EncounterPlayerState,
  EncounterFleeResult,
} from '@/lib/api/combat';
import { formatEncounterMobDisplayName, mobBaseName, parseEncounterMobSlot } from '@pocketrealm/shared';
import type {
  CombatTemplateData, EncounterMobRole, ExpeditionMobInfo, ExpeditionRoundLog, MobTelegraphEntry,
} from '@pocketrealm/shared';

type CombatState = 'room_preview' | 'auto_playback' | 'manual_combat' | 'room_result';
type EncounterSkillXpGrants = NonNullable<EncounterAutoResolveResponse['skillXpGrants']>;

export interface EncounterSiteCombatViewProps {
  siteId: string;
  siteName: string;
  zoneName: string;
  mobFamilyName: string;
  currentRoom: number;
  totalRooms: number;
  initialMobs: ExpeditionMobInfo[];
  playerState: EncounterPlayerState;
  templates: CombatTemplateData[];
  hasDecayedMobs: boolean;
  onAutoResolve: () => Promise<EncounterAutoResolveResponse>;
  onStartRoom: () => Promise<EncounterStartRoomResponse>;
  onResolveRound: (action: { action: string; targetMobSlot?: number }) => Promise<EncounterManualRoundResponse>;
  onAbandon: () => Promise<void>;
  onAdvanceRoom: () => Promise<{
    currentRoom: number;
    mobs: ExpeditionMobInfo[];
    playerState: EncounterPlayerState;
    hasDecayedMobs: boolean;
    siteAutoCleared?: boolean;
  }>;
  onComplete: (outcome: 'cleared' | 'defeated' | 'abandoned') => void;
  onActivateTemplate: (templateId: string) => void;
  setError: (msg: string | null) => void;
  /** If true, probe for an existing combat session on mount and auto-resume */
  resumeSession?: boolean;
  /** A new player's first fight has nothing to choose yet. */
  isFirstFight?: boolean;
}

/** So many rounds can still have numbers rising on the stage. */
const SHOWN_ROUNDS = 2;

function parseMobSlot(mobId: string): number {
  return parseEncounterMobSlot(mobId) ?? 0;
}

function updateMobsFromSnapshot(
  mobs: ExpeditionMobInfo[],
  mobStates: EncounterRoundSnapshot['mobStates'],
): ExpeditionMobInfo[] {
  return mobs.map(mob => {
    const slot = parseMobSlot(mob.id);
    const ms = mobStates.find(s => s.slot === slot);
    if (!ms) return { ...mob, hp: 0, activeEffects: [] }; // Not in response = dead
    return { ...mob, role: ms.role ?? mob.role, hp: ms.hp, maxHp: ms.maxHp, activeEffects: ms.activeEffects };
  });
}

function startRoomMobsToExpeditionMobs(
  mobs: ReadonlyArray<{
    mobId: string;
    name: string;
    prefix: string | null;
    role: EncounterMobRole;
    hp: number;
    maxHp: number;
  }>,
): ExpeditionMobInfo[] {
  return mobs.map(m => ({
    id: m.mobId,
    name: m.name,
    prefix: m.prefix,
    role: m.role,
    hp: m.hp,
    maxHp: m.maxHp,
    activeEffects: [],
  }));
}

/** The round and the player's move in it. */
function RoundCaption({ log, totalRounds }: { log: ExpeditionRoundLog; totalRounds?: number }) {
  const [move] = [...log.phases.defences, ...log.phases.playerAttacks];
  return (
    <>
      <span className="font-pixel text-[8px] text-[var(--rpg-text-secondary)]">
        Round {log.round}{totalRounds && ` / ${totalRounds}`}
      </span>
      {move && (
        <span className="ml-2 text-[var(--rpg-text-primary)]">
          {move.entryType === 'exhausted' ? 'Exhausted' : move.actionLabel}
        </span>
      )}
    </>
  );
}

export function EncounterSiteCombatView(props: EncounterSiteCombatViewProps) {
  const [state, setState] = useState<CombatState>('room_preview');
  const [currentRoom, setCurrentRoom] = useState(props.currentRoom);
  const [mobs, setMobs] = useState<ExpeditionMobInfo[]>(props.initialMobs);
  const [playerState, setPlayerState] = useState(props.playerState);
  const [roundLogs, setRoundLogs] = useState<ExpeditionRoundLog[]>([]);
  /** Attacks announced for the first round. Later ones are in the log of the round before. */
  const [firstTelegraphs, setFirstTelegraphs] = useState<MobTelegraphEntry[]>([]);
  const [targetMobId, setTargetMobId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [outcome, setOutcome] = useState<'cleared' | 'defeated' | 'site_cleared' | null>(null);
  const [chestReward, setChestReward] = useState<EncounterAutoResolveResponse['chestReward'] | null>(null);
  const [fleeResult, setFleeResult] = useState<EncounterFleeResult | null>(null);
  const [respawnedTo, setRespawnedTo] = useState<string | null>(null);
  const [hasDecayedMobs, setHasDecayedMobs] = useState(props.hasDecayedMobs);
  const [xpGrants, setXpGrants] = useState<EncounterSkillXpGrants>([]);

  const shareText = useMemo(() => {
    if (roundLogs.length === 0) return '';

    return formatEncounterSiteShareText({
      outcome: outcome === 'defeated'
        ? 'Defeat'
        : outcome === 'cleared' || outcome === 'site_cleared'
          ? 'Victory'
          : 'In Progress',
      siteName: props.siteName,
      room: currentRoom,
      totalRooms: props.totalRooms,
      rounds: roundLogs,
      rewards: {
        xp: xpGrants.reduce((sum, grant) => sum + grant.xpAfterEfficiency, 0),
        skillXpGrants: xpGrants,
        loot: [],
      },
      chestReward,
    });
  }, [chestReward, currentRoom, outcome, props.siteName, props.totalRooms, roundLogs, xpGrants]);

  // Auto-playback state
  const [playbackRounds, setPlaybackRounds] = useState<EncounterRoundSnapshot[]>([]);
  const isPlayingBackRef = useRef(false);
  const playbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playbackResolveRef = useRef<(() => void) | null>(null);

  // Cancel playback on unmount to prevent setState on unmounted component
  useEffect(() => {
    return () => {
      isPlayingBackRef.current = false;
      if (playbackTimerRef.current) clearTimeout(playbackTimerRef.current);
    };
  }, []);

  const showStartedRoom = (room: EncounterStartRoomResponse) => {
    setMobs(startRoomMobsToExpeditionMobs(room.mobs));
    setPlayerState(room.playerState);
    setFirstTelegraphs(room.telegraphs ?? []);
  };

  // On mount, if resuming, probe for an existing manual combat session
  const hasProbed = useRef(false);
  useEffect(() => {
    if (!props.resumeSession || hasProbed.current || state !== 'room_preview') return;
    hasProbed.current = true;

    (async () => {
      try {
        const result = await props.onStartRoom();
        showStartedRoom(result);
        setRoundLogs(result.roundLogs ?? []);
        // Otherwise the probe has created a fresh session
        if (result.roundNumber > 0) setState('manual_combat');
      } catch {
        // No session exists or site error — stay in room_preview
      }
    })();
  }, [props.resumeSession]); // eslint-disable-line react-hooks/exhaustive-deps

  // --- Handlers ---

  const handleAutoResolve = useCallback(async () => {
    setLoading(true);
    try {
      const result = await props.onAutoResolve();

      // Seed mob list from auto-resolve response (mobs weren't loaded in preview)
      if (result.initialMobs) {
        setMobs(startRoomMobsToExpeditionMobs(result.initialMobs));
      }
      setFirstTelegraphs(result.telegraphs ?? []);

      setPlaybackRounds(result.rounds);
      isPlayingBackRef.current = true;
      setState('auto_playback');
      setOutcome(result.outcome);
      if (result.chestReward) setChestReward(result.chestReward);
      if (result.fleeResult) setFleeResult(result.fleeResult);
      if (result.respawnedTo) setRespawnedTo(result.respawnedTo.townName);
      if (result.skillXpGrants) setXpGrants(result.skillXpGrants);

      const waitForNextRound = () => new Promise<void>(resolve => {
        playbackResolveRef.current = resolve;
        playbackTimerRef.current = setTimeout(() => { playbackTimerRef.current = null; playbackResolveRef.current = null; resolve(); }, 1200);
      });

      // Start animated playback
      if (result.telegraphs?.length) await waitForNextRound();
      for (let i = 0; i < result.rounds.length; i++) {
        if (!isPlayingBackRef.current) break;

        const snapshot = result.rounds[i];
        setRoundLogs(prev => [...prev, snapshot.log]);
        setMobs(prev => updateMobsFromSnapshot(prev, snapshot.mobStates));
        setPlayerState(snapshot.playerState);
        await waitForNextRound();
      }

      isPlayingBackRef.current = false;
      setState('room_result');
    } catch (err) {
      props.setError((err as Error).message ?? 'Auto-resolve failed');
    } finally {
      setLoading(false);
    }
  }, [props.onAutoResolve]);

  const handleSkipPlayback = useCallback(() => {
    isPlayingBackRef.current = false;
    if (playbackTimerRef.current) { clearTimeout(playbackTimerRef.current); playbackTimerRef.current = null; }
    if (playbackResolveRef.current) { playbackResolveRef.current(); playbackResolveRef.current = null; }
    const lastRound = playbackRounds[playbackRounds.length - 1];
    if (lastRound) {
      setRoundLogs(playbackRounds.map(r => r.log));
      setMobs(prev => updateMobsFromSnapshot(prev, lastRound.mobStates));
      setPlayerState(lastRound.playerState);
    }
    setState('room_result');
    setLoading(false);
  }, [playbackRounds]);

  const handleStartManual = useCallback(async () => {
    setLoading(true);
    try {
      showStartedRoom(await props.onStartRoom());
      setState('manual_combat');
    } catch (err) {
      props.setError((err as Error).message ?? 'Failed to start room');
    } finally {
      setLoading(false);
    }
  }, [props.onStartRoom]);

  const handleNextRound = useCallback(async () => {
    setLoading(true);
    try {
      const targetSlot = targetMobId ? parseMobSlot(targetMobId) : undefined;
      const result = await props.onResolveRound({
        action: 'template',
        targetMobSlot: targetSlot,
      });

      setRoundLogs(prev => [...prev, result.roundLog]);
      setMobs(prev => updateMobsFromSnapshot(prev, result.mobStates));
      setPlayerState(result.playerState);

      if (result.outcome === 'cleared' || result.outcome === 'site_cleared') {
        setOutcome(result.outcome);
        if (result.chestReward) setChestReward(result.chestReward);
        if (result.skillXpGrants) setXpGrants(result.skillXpGrants);
        setState('room_result');
      } else if (result.outcome === 'defeated') {
        setOutcome('defeated');
        if (result.fleeResult) setFleeResult(result.fleeResult);
        if (result.respawnedTo) setRespawnedTo(result.respawnedTo.townName);
        setState('room_result');
      }
    } catch (err) {
      props.setError((err as Error).message ?? 'Failed to resolve round');
    } finally {
      setLoading(false);
    }
  }, [targetMobId, props.onResolveRound]);

  const handleContinue = useCallback(async () => {
    setLoading(true);
    try {
      const nextRoom = await props.onAdvanceRoom();
      if (nextRoom.siteAutoCleared) {
        // All remaining rooms decayed — site auto-cleared
        setOutcome('site_cleared');
        setState('room_result');
        return;
      }
      setCurrentRoom(nextRoom.currentRoom);
      setMobs(nextRoom.mobs);
      setPlayerState(nextRoom.playerState);
      setHasDecayedMobs(nextRoom.hasDecayedMobs);
      setFirstTelegraphs([]);
      setRoundLogs([]);
      setOutcome(null);
      setChestReward(null);
      setFleeResult(null);
      setRespawnedTo(null);
      setXpGrants([]);
      setTargetMobId(null);
      setState('room_preview');
    } catch (err) {
      props.setError('Failed to advance room');
    } finally {
      setLoading(false);
    }
  }, [props.onAdvanceRoom]);

  const handleRetry = useCallback(async () => {
    setLoading(true);
    try {
      showStartedRoom(await props.onStartRoom());
      setRoundLogs([]);
      setOutcome(null);
      setFleeResult(null);
      setRespawnedTo(null);
      setXpGrants([]);
      setTargetMobId(null);
      setState('room_preview');
    } catch (err) {
      props.setError('Failed to retry room');
    } finally {
      setLoading(false);
    }
  }, [props.onStartRoom]);

  const handleAbandon = useCallback(async () => {
    setLoading(true);
    try {
      await props.onAbandon();
      props.onComplete('abandoned');
    } catch (err) {
      props.setError('Failed to abandon site');
    } finally {
      setLoading(false);
    }
  }, [props.onAbandon, props.onComplete]);

  const { stageRef, resultRef } = useFightInView(state, state === 'room_result');

  // --- Render ---

  const lastLog = roundLogs.at(-1);
  const telegraphs = state === 'room_result' ? [] : lastLog?.telegraphs ?? firstTelegraphs;

  return (
    <div className="flex flex-col gap-3">
      <FirstVisitHowTo
        storageKey="howto_encounter_sites"
        title="Encounter Sites"
        sections={[
          {
            heading: 'Multi-Room Combat',
            text: 'Encounter sites are multi-room dungeons. Clear each room to advance. Your HP, stamina, and mana carry between rooms but regenerate naturally while you\'re between fights.',
          },
          {
            heading: 'Auto-Resolve vs Manual',
            text: 'Auto-resolve uses your active combat template to clear a room instantly. Fighting manually lets you control each round. Auto-resolved rooms earn a bonus loot chance on site completion.',
          },
          {
            heading: 'Announced Attacks',
            text: 'A red sign above a monster announces a strong attack for the next round, with the damage to expect. Counter stops physical attacks, Ward stops magic ones, and a monster that is stopped loses its next move. Reactions in your combat template can answer by themselves.',
          },
          {
            heading: 'Splash Cascade',
            text: 'Encounter site combat features Splash Cascade: when your attack misses, it bounces to other enemies in the room. Each bounce re-rolls hit chance against a new target. Expand the combat log to see the full cascade chain.',
          },
          {
            heading: 'Mob Decay',
            text: 'Encounter site mobs decay over time. If all mobs in remaining rooms decay, the site auto-clears and you receive your chest reward. Decayed rooms disable the auto-resolve bonus.',
          },
          {
            heading: 'Chest Reward',
            text: 'Clearing all rooms unlocks a chest with materials and a chance at a recipe. More rooms auto-resolved = better bonus rolls.',
          },
        ]}
      />

      <div ref={stageRef} className={CLEAR_OF_BARS}>
        <FightStage
          backgroundSrc={zoneImageSrc(props.zoneName)}
          header={
            <>
              <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-2">
                <h3 className="text-sm font-pixel text-[var(--rpg-gold)]">{props.siteName}</h3>
                <span className="text-xs text-[var(--rpg-text-secondary)]">{props.mobFamilyName}</span>
              </div>
              <RoomProgressBar currentRoom={currentRoom} totalRooms={props.totalRooms} />
            </>
          }
          hero={{ name: 'You', ...playerState, effects: playerState.activeEffects }}
          foes={mobs.map((mob) => ({
            id: mob.id,
            name: formatEncounterMobDisplayName(mob, { includeRole: false }),
            role: mob.role,
            imageSrc: monsterImageSrc(mobBaseName(mob)),
            hp: mob.hp,
            maxHp: mob.maxHp,
            effects: mob.activeEffects,
            warning: telegraphs.find(({ mobId }) => mobId === mob.id),
          }))}
          beats={roundLogs.slice(-SHOWN_ROUNDS).map(beatOfRound)}
          caption={(lastLog || telegraphs.length > 0 || state === 'manual_combat') && (
            <div>
              {lastLog
                ? <RoundCaption log={lastLog} totalRounds={state === 'auto_playback' ? playbackRounds.length : undefined} />
                : state === 'manual_combat' && mobs.length > 1 && 'Tap a monster to target it.'}
              {telegraphs.length > 0 && (
                <div className="font-bold text-[var(--rpg-red-light)]">
                  {telegraphs.length === 1
                    ? telegraphs[0].warningText
                    : `${telegraphs.length} monsters are preparing strong attacks!`}
                </div>
              )}
            </div>
          )}
          targetId={targetMobId}
          onSetTarget={state === 'room_preview' || state === 'manual_combat' ? setTargetMobId : undefined}
        />
      </div>

      {/* Action buttons — context dependent */}
      {state === 'auto_playback' && (
        <div className="text-center">
          <PixelButton size="sm" onClick={handleSkipPlayback} variant="secondary">
            Skip
          </PixelButton>
        </div>
      )}

      {state === 'room_preview' && (
        <>
          {hasDecayedMobs && (
            <div className="text-xs text-[var(--rpg-gold)] bg-[var(--rpg-gold)]/10 border border-[var(--rpg-gold)]/30 rounded px-3 py-2">
              Decayed mobs detected — auto-resolve bonus disabled for this room.
            </div>
          )}
          <CombatActionButtons
            loading={loading}
            actions={props.isFirstFight ? [
              { key: 'auto', label: 'Fight!', subtext: 'Your plan makes every move. Sit back and watch.', onClick: handleAutoResolve },
            ] : [
              { key: 'auto', label: 'Auto-Resolve', subtext: 'Uses active template — bonus loot chance', onClick: handleAutoResolve },
              { key: 'manual', label: 'Fight Manually', subtext: 'Control each round — switch templates mid-fight', onClick: handleStartManual },
              { key: 'abandon', label: 'Abandon', onClick: handleAbandon, variant: 'danger' },
            ]}
          />
          <TemplateQuickSwitch
            templates={props.templates}
            activeTemplateId={props.templates.find(t => t.isActive)?.id ?? props.templates[0]?.id ?? null}
            onActivate={props.onActivateTemplate}
          />
        </>
      )}

      {state === 'manual_combat' && (
        <>
          <CombatActionButtons
            loading={loading}
            actions={[
              { key: 'next-round', label: 'Next Round', onClick: handleNextRound },
              { key: 'abandon', label: 'Abandon', onClick: handleAbandon, variant: 'danger' },
            ]}
          />
          <TemplateQuickSwitch
            templates={props.templates}
            activeTemplateId={props.templates.find(t => t.isActive)?.id ?? props.templates[0]?.id ?? null}
            onActivate={props.onActivateTemplate}
          />
        </>
      )}

      {/* Room result */}
      {state === 'room_result' && (
        <div ref={resultRef} className={CLEAR_OF_BARS}>
          <PixelCard>
            {(outcome === 'cleared') && currentRoom < props.totalRooms && (
              <>
                <h3 className="text-sm font-pixel text-[var(--rpg-green-light)]">
                  Room {currentRoom} Cleared!
                </h3>
                <p className="text-xs text-[var(--rpg-text-secondary)] mt-1">
                  {roundLogs.length} rounds — carry HP: {Math.floor(playerState.hp)}/{playerState.maxHp}
                </p>
                {xpGrants && xpGrants.length > 0 && (
                  <div className="mt-1 space-y-0.5">
                    {xpGrants.map(g => (
                      <div key={g.skillType} className="text-xs text-[var(--rpg-text-primary)]">
                        +{g.xpAfterEfficiency} {g.skillType.charAt(0).toUpperCase() + g.skillType.slice(1)} XP
                        {g.leveledUp && <span className="text-[var(--rpg-gold)] ml-1">Level {g.newLevel}!</span>}
                      </div>
                    ))}
                  </div>
                )}
                <TemplateQuickSwitch
                  templates={props.templates}
                  activeTemplateId={props.templates.find(t => t.isActive)?.id ?? props.templates[0]?.id ?? null}
                  onActivate={props.onActivateTemplate}
                />
                <div className="mt-2">
                  <PixelButton onClick={handleContinue} disabled={loading}>
                    Continue to Room {currentRoom + 1}
                  </PixelButton>
                </div>
              </>
            )}

            {(outcome === 'site_cleared' || (outcome === 'cleared' && currentRoom >= props.totalRooms)) && (
              <>
                <h3 className="text-sm font-pixel text-[var(--rpg-gold)]">
                  Site Cleared!
                </h3>
                {chestReward && (
                  <div className="mt-2 space-y-1">
                    <span className="text-xs font-pixel text-[var(--rpg-gold)]">
                      {chestReward.rarity.charAt(0).toUpperCase() + chestReward.rarity.slice(1)} Chest
                    </span>
                    {chestReward.materials.map(m => (
                      <div key={m.itemTemplateId} className="text-xs text-[var(--rpg-text-primary)]">
                        {m.name} x{m.quantity}
                      </div>
                    ))}
                    {chestReward.recipe && (
                      <div className="text-xs text-[var(--rpg-blue-light)]">
                        Recipe: {chestReward.recipe.name}
                      </div>
                    )}
                  </div>
                )}
                {xpGrants && xpGrants.length > 0 && (
                  <div className="mt-1 space-y-0.5">
                    {xpGrants.map(g => (
                      <div key={g.skillType} className="text-xs text-[var(--rpg-text-primary)]">
                        +{g.xpAfterEfficiency} {g.skillType.charAt(0).toUpperCase() + g.skillType.slice(1)} XP
                        {g.leveledUp && <span className="text-[var(--rpg-gold)] ml-1">Level {g.newLevel}!</span>}
                      </div>
                    ))}
                  </div>
                )}
                <div className="mt-2">
                  <PixelButton onClick={() => props.onComplete('cleared')}>Done</PixelButton>
                </div>
              </>
            )}

            {outcome === 'defeated' && (
              <>
                <h3 className="text-sm font-pixel text-[var(--rpg-red)]">
                  {fleeResult?.isRecovering ? 'Knocked Out' : 'Defeated'} in Room {currentRoom}
                </h3>
                <div className="text-xs text-[var(--rpg-text-secondary)] mt-1 space-y-0.5">
                  {fleeResult?.isRecovering && respawnedTo && (
                    <p>You were knocked out and woke up in {respawnedTo}.</p>
                  )}
                  {fleeResult && !fleeResult.isRecovering && (
                    <p>You escaped with {fleeResult.remainingHp} HP.</p>
                  )}
                  {fleeResult?.goldLost ? (
                    <p>Lost {fleeResult.goldLost.toLocaleString()} gold.</p>
                  ) : null}
                  <p>Retrying charges the turn cost again.</p>
                </div>
                <div className="flex gap-2 mt-2">
                  <PixelButton onClick={handleRetry} disabled={loading}>Retry Room</PixelButton>
                  <PixelButton onClick={handleAbandon} variant="danger" disabled={loading}>Abandon Site</PixelButton>
                </div>
              </>
            )}
          </PixelCard>
        </div>
      )}

      {/* Round logs */}
      {roundLogs.length > 0 && (
        <div className="space-y-2">
          <div className="flex justify-end">
            <CopyButton text={shareText} />
          </div>
          <CombatRoundLog roundLogs={roundLogs} playerId="self" />
        </div>
      )}
    </div>
  );
}
