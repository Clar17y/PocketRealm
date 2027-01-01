'use client';

import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { PixelCard } from '@/components/PixelCard';
import { PixelButton } from '@/components/PixelButton';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { CopyButton } from '@/components/common/CopyButton';
import { DockedActionBar } from '@/components/common/DockedActionBar';
import { RoomProgressBar, TemplateQuickSwitch, CombatRoundLog } from '@/components/common/combat';
import { FirstVisitHowTo } from '@/components/common/FirstVisitHowTo';
import { ANNOUNCED_ATTACKS_HOW_TO } from '@/components/combat/announcedAttacks.constants';
import { FightModeBar } from '@/components/combat/FightModeBar';
import { FightStage } from '@/components/combat/FightStage';
import { beatsOfRounds } from '@/components/combat/fightStageUtils';
import { MoveBar } from '@/components/combat/MoveBar';
import { RoundCaption } from '@/components/combat/RoundCaption';
import { TEMPLATE_BONUS } from '@/components/combat/templateBonus.constants';
import { TemplateBonusNote } from '@/components/combat/TemplateBonusNote';
import { XpGrantList } from '@/components/combat/XpGrantList';
import { CLEAR_OF_BARS, useFightInView } from '@/hooks/useFightInView';
import { monsterImageSrc, zoneImageSrc } from '@/lib/assets';
import { formatEncounterSiteShareText } from '@/lib/combatShare';
import type {
  EncounterAutoResolveResponse,
  EncounterStartRoomResponse,
  EncounterManualRoundResponse,
  EncounterRoundChoice,
  EncounterRoundSnapshot,
  EncounterPlayerState,
  EncounterFleeResult,
} from '@/lib/api/combat';
import { formatEncounterMobDisplayName, mobBaseName, parseEncounterMobSlot } from '@pocketrealm/shared';
import type {
  CombatTemplateData, ExpeditionMobInfo, ExpeditionRoundLog, MobTelegraphEntry, NextRoundView,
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
  /** Moves from the skill tree */
  unlockedActions: string[];
  onAutoResolve: () => Promise<EncounterAutoResolveResponse>;
  onStartRoom: () => Promise<EncounterStartRoomResponse>;
  onResolveRound: (choice: EncounterRoundChoice) => Promise<EncounterManualRoundResponse>;
  onAbandon: () => Promise<void>;
  onAdvanceRoom: () => Promise<{
    currentRoom: number;
    mobs: ExpeditionMobInfo[];
    playerState: EncounterPlayerState;
    siteAutoCleared?: boolean;
  }>;
  onComplete: (outcome: 'cleared' | 'defeated' | 'abandoned') => void;
  onActivateTemplate: (templateId: string) => Promise<void>;
  setError: (msg: string | null) => void;
  /** If true, probe for an existing combat session on mount and auto-resume */
  resumeSession?: boolean;
  /** A new player's first fight has nothing to choose yet. */
  isFirstFight?: boolean;
}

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

function startRoomMobsToExpeditionMobs(mobs: EncounterStartRoomResponse['mobs']): ExpeditionMobInfo[] {
  return mobs.map(m => ({
    id: m.mobId,
    name: m.name,
    prefix: m.prefix,
    role: m.role,
    hp: m.hp,
    maxHp: m.maxHp,
    activeEffects: m.activeEffects ?? [],
  }));
}

/** What the player can go by in the next round, if the server lets them pick their moves */
function readNextRound({ byHand = false, nextAction, potions = {} }: Partial<NextRoundView>): NextRoundView | null {
  return nextAction ? { byHand, nextAction, potions } : null;
}

export function EncounterSiteCombatView(props: EncounterSiteCombatViewProps) {
  const [state, setState] = useState<CombatState>('room_preview');
  const [currentRoom, setCurrentRoom] = useState(props.currentRoom);
  const [mobs, setMobs] = useState<ExpeditionMobInfo[]>(props.initialMobs);
  const [playerState, setPlayerState] = useState(props.playerState);
  const [roundLogs, setRoundLogs] = useState<ExpeditionRoundLog[]>([]);
  /** Attacks announced for the first round. Later ones are in the log of the round before. */
  const [firstTelegraphs, setFirstTelegraphs] = useState<MobTelegraphEntry[]>([]);
  /** Missing if the server doesn't let players pick their moves yet */
  const [nextRound, setNextRound] = useState<NextRoundView | null>(null);
  const [targetMobId, setTargetMobId] = useState<string | null>(null);
  const [isAskingToAbandon, setIsAskingToAbandon] = useState(false);
  const [loading, setLoading] = useState(false);
  const [outcome, setOutcome] = useState<'cleared' | 'defeated' | 'site_cleared' | null>(null);
  const [chestReward, setChestReward] = useState<EncounterAutoResolveResponse['chestReward'] | null>(null);
  const [fleeResult, setFleeResult] = useState<EncounterFleeResult | null>(null);
  const [respawnedTo, setRespawnedTo] = useState<string | null>(null);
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

  const showStartedRoom = (room: EncounterStartRoomResponse, nextState: CombatState) => {
    if (room.siteAutoCleared) {
      // The monsters have all gone in the meantime, and the chest is there already
      setOutcome('site_cleared');
      setChestReward(room.chestReward ?? null);
      setState('room_result');
      return;
    }
    setMobs(startRoomMobsToExpeditionMobs(room.mobs));
    setPlayerState(room.playerState);
    setFirstTelegraphs(room.telegraphs ?? []);
    setRoundLogs(room.roundLogs ?? []);
    setNextRound(readNextRound(room));
    setState(nextState);
  };

  // On mount, if resuming, probe for an existing manual combat session
  const hasProbed = useRef(false);
  useEffect(() => {
    if (!props.resumeSession || hasProbed.current || state !== 'room_preview') return;
    hasProbed.current = true;

    (async () => {
      try {
        const result = await props.onStartRoom();
        // Without a round the probe has created a fresh session
        showStartedRoom(result, result.roundNumber > 0 ? 'manual_combat' : 'room_preview');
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

      // The answer has the whole fight, also the rounds by hand that have been on the stage
      const shownRounds = roundLogs.length;
      if (shownRounds === 0) {
        // Seed mob list from auto-resolve response (mobs weren't loaded in preview)
        setMobs(startRoomMobsToExpeditionMobs(result.initialMobs));
        setFirstTelegraphs(result.telegraphs ?? []);
      }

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
      if (shownRounds === 0 && result.telegraphs?.length) await waitForNextRound();
      for (const snapshot of result.rounds.slice(shownRounds)) {
        if (!isPlayingBackRef.current) break;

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
  }, [props.onAutoResolve, roundLogs.length]);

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
      showStartedRoom(await props.onStartRoom(), 'manual_combat');
    } catch (err) {
      props.setError((err as Error).message ?? 'Failed to start room');
    } finally {
      setLoading(false);
    }
  }, [props.onStartRoom]);

  /** The monster that the player has picked, as long as it lives */
  const target = mobs.find(({ id, hp }) => id === targetMobId && hp > 0);
  const targetMobSlot = target && parseMobSlot(target.id);

  const handleRound = useCallback(async (action?: string) => {
    setLoading(true);
    try {
      const result = await props.onResolveRound({ action, targetMobSlot });

      setRoundLogs(prev => [...prev, result.roundLog]);
      setMobs(prev => updateMobsFromSnapshot(prev, result.mobStates));
      setPlayerState(result.playerState);
      setNextRound(readNextRound(result));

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
  }, [targetMobSlot, props.onResolveRound]);

  const handleSwitchTemplate = useCallback(async (templateId: string) => {
    setLoading(true);
    try {
      await props.onActivateTemplate(templateId);
      // The next move comes from the new template
      if (nextRound) setNextRound(readNextRound(await props.onStartRoom()));
    } catch (err) {
      props.setError((err as Error).message ?? 'Failed to switch templates');
    } finally {
      setLoading(false);
    }
  }, [nextRound, props.onActivateTemplate, props.onStartRoom]);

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
      setFirstTelegraphs([]);
      setRoundLogs([]);
      setNextRound(null);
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
      const room = await props.onStartRoom();
      setOutcome(null);
      setFleeResult(null);
      setRespawnedTo(null);
      setXpGrants([]);
      setTargetMobId(null);
      showStartedRoom(room, 'room_preview');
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
  const templateSwitch = (
    <TemplateQuickSwitch
      templates={props.templates}
      activeTemplateId={props.templates.find(t => t.isActive)?.id ?? props.templates[0]?.id ?? null}
      onActivate={(templateId) => void handleSwitchTemplate(templateId)}
      disabled={loading}
    />
  );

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
            heading: 'By Template or by Hand',
            text: `If your template fights alone, the room pays ${TEMPLATE_BONUS}. Round by round you see its next move and can replace it, or tap the monster you want to hit.`,
          },
          ANNOUNCED_ATTACKS_HOW_TO,
          {
            heading: 'Splash Cascade',
            text: 'Encounter site combat features Splash Cascade: when your attack misses, it bounces to other enemies in the room. Each bounce re-rolls hit chance against a new target. Expand the combat log to see the full cascade chain.',
          },
          {
            heading: 'Mob Decay',
            text: 'Encounter site mobs decay over time. If all mobs in remaining rooms decay, the site auto-clears and you receive your chest reward. A room that has decayed completely earns no extra loot.',
          },
          {
            heading: 'Chest Reward',
            text: 'Clearing all rooms unlocks a chest with materials and a chance at a recipe. The more rooms your template has won alone, the more is in it.',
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
            imageSrc: monsterImageSrc(mobBaseName(mob), mob.prefix),
            hp: mob.hp,
            maxHp: mob.maxHp,
            effects: mob.activeEffects,
            warning: telegraphs.find(({ mobId }) => mobId === mob.id),
          }))}
          beats={beatsOfRounds(roundLogs)}
          caption={(lastLog || telegraphs.length > 0 || state === 'manual_combat') && (
            <RoundCaption
              log={lastLog}
              totalRounds={state === 'auto_playback' ? playbackRounds.length : undefined}
              hint={state === 'manual_combat' && mobs.length > 1 && 'Tap a monster to target it.'}
              telegraphs={telegraphs}
            />
          )}
          targetId={target?.id}
          onSetTarget={state === 'manual_combat' && !loading ? setTargetMobId : undefined}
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

      {state === 'room_preview' && (props.isFirstFight ? (
        <DockedActionBar>
          <PixelButton className="w-full leading-tight" onClick={() => void handleAutoResolve()} disabled={loading}>
            Fight!
            <span className="block text-xs font-normal">Your plan makes every move. Sit back and watch.</span>
          </PixelButton>
        </DockedActionBar>
      ) : (
        <FightModeBar
          disabled={loading}
          onStartFight={() => void handleStartManual()}
          onAutoResolve={() => void handleAutoResolve()}
        />
      ))}

      {state === 'manual_combat' && (
        <DockedActionBar>
          {nextRound ? (
            <MoveBar
              unlockedActions={props.unlockedActions}
              next={nextRound.nextAction}
              stamina={playerState.stamina}
              mana={playerState.mana}
              activeEffects={playerState.activeEffects}
              potions={nextRound.potions}
              telegraphs={telegraphs}
              disabled={loading}
              onPlay={(action) => void handleRound(action)}
              onAutoResolve={() => void handleAutoResolve()}
            />
          ) : (
            <PixelButton className="w-full" onClick={() => void handleRound()} disabled={loading}>Next Round</PixelButton>
          )}
        </DockedActionBar>
      )}

      {(state === 'room_preview' || state === 'manual_combat') && !props.isFirstFight && (
        <div className="space-y-3 text-xs text-[var(--rpg-text-secondary)]">
          {state === 'manual_combat' && nextRound && <TemplateBonusNote byHand={nextRound.byHand} place="room" />}
          {templateSwitch}
          <button
            type="button"
            onClick={() => setIsAskingToAbandon(true)}
            disabled={loading}
            className="underline hover:text-[var(--rpg-text-primary)] disabled:opacity-50"
          >
            Abandon this site
          </button>
        </div>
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
                  {roundLogs.length} rounds, {Math.floor(playerState.hp)}/{playerState.maxHp} HP left
                </p>
                <XpGrantList grants={xpGrants} />
                {templateSwitch}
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
                <XpGrantList grants={xpGrants} />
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
                  <PixelButton onClick={() => setIsAskingToAbandon(true)} variant="danger" disabled={loading}>Abandon Site</PixelButton>
                </div>
              </>
            )}
          </PixelCard>
        </div>
      )}

      {isAskingToAbandon && (
        <ConfirmModal
          title="Abandon this site?"
          message="The site and its chest are gone for good. What you have earned in its rooms stays yours."
          confirmLabel="Abandon"
          variant="danger"
          onConfirm={() => {
            setIsAskingToAbandon(false);
            void handleAbandon();
          }}
          onCancel={() => setIsAskingToAbandon(false)}
        />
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
