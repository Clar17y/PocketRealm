import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@pocketrealm/database';
import {
  formatEncounterMobDisplayName,
  type EncounterMobRole,
} from '@pocketrealm/shared';
import { AppError } from '../../middleware/errorHandler';
import { asyncHandler } from '../../utils/asyncHandler';
import { buildPagination, serializeXpGrant } from '../../utils/routeHelpers.js';
import {
  computeZoneModifiers,
  filterEventModifiers,
  getActiveEventsForZone,
  getActiveWorldWideEvents,
  type EventModifierBadge,
} from '../../services/worldEventService';
import {
  listEncounterSitesQuerySchema,
  applyEncounterSiteDecayInMemory,
  applyEncounterSiteDecayAndPersist,
  countEncounterSiteState,
  getAllAliveMobsInRoom,
  parseEncounterSiteMobs,
} from '../../services/combat/helpers';
import { getGameNumbers } from '../../services/gameNumbersService';
import { buildEncounterSiteMobPreview } from '../../services/encounterSiteMobRoleService';
import {
  autoResolveEncounterRoom,
  startManualEncounterRoom,
  resolveManualEncounterRound,
  clearManualCombatSession,
  isManualCombatSessionPersistenceError,
  isSiteUnavailable,
} from '../../services/encounterSiteCombatService';
import type { SiteFightEnd } from '../../services/encounterSiteFight';
import { buildStateUpdates, mergeLootIntoStateUpdates } from '../../services/stateUpdateHelpers.js';
import { requireActiveSeason } from '../../middleware/seasonGuard';

const abandonSchema = z.object({
  zoneId: z.guid().optional(),
});

const roundSchema = z.object({
  // Older websites ask for the move of the template by this name instead of leaving it out
  action: z.string().min(1).max(64).transform((action) => action === 'template' ? undefined : action).optional(),
  targetMobSlot: z.number().int().optional(),
});

async function mapChestRewardDTO(completionRewards: SiteFightEnd['completionRewards']) {
  if (!completionRewards) return undefined;

  // Look up item template names for the loot
  const templateIds = [...new Set(completionRewards.loot.map(l => l.itemTemplateId))];
  const templates = templateIds.length > 0
    ? await prisma.itemTemplate.findMany({
        where: { id: { in: templateIds } },
        select: { id: true, name: true },
      })
    : [];
  const nameMap = new Map(templates.map(t => [t.id, t.name]));

  return {
    rarity: completionRewards.chestRarity,
    materials: completionRewards.loot.map(l => ({
      itemTemplateId: l.itemTemplateId,
      name: nameMap.get(l.itemTemplateId) ?? l.itemTemplateId,
      quantity: l.quantity,
    })),
    recipe: completionRewards.recipeUnlocked
      ? { recipeId: completionRewards.recipeUnlocked.recipeId, name: completionRewards.recipeUnlocked.recipeName }
      : null,
  };
}

/** What the end of a fight has changed for the player */
async function toFightEndDTO(
  playerId: string,
  {
    completionRewards, pendingLootSessionId, xpGrants, questProgress, durabilityDamagedItemIds, fleeResult, respawnedTo,
  }: Omit<SiteFightEnd, 'outcome'>,
) {
  const stateUpdates = await buildStateUpdates(playerId, ['hp', 'resources', 'buffs', 'skills', 'characterProgression']);
  stateUpdates.activeEncounterSiteId = null;

  // Merge chest reward + durability-damaged items into stateUpdates so frontend stays in sync
  const newItemIds = completionRewards?.newItemIds ?? [];
  const updatedItemIds = [...(completionRewards?.updatedItemIds ?? []), ...durabilityDamagedItemIds];
  if (newItemIds.length > 0 || updatedItemIds.length > 0) {
    await mergeLootIntoStateUpdates(playerId, newItemIds, updatedItemIds, stateUpdates);
  }

  // On defeat the player is respawned to a town — sync the zone in the UI
  if (respawnedTo) {
    const player = await prisma.player.findUnique({ where: { id: playerId }, select: { currentZoneId: true } });
    if (player?.currentZoneId) stateUpdates.currentZoneId = player.currentZoneId;
  }

  return {
    chestReward: await mapChestRewardDTO(completionRewards),
    ...(pendingLootSessionId ? { pendingLootSessionId } : {}),
    ...(xpGrants.length ? { skillXpGrants: xpGrants.map(serializeXpGrant) } : {}),
    ...(questProgress.length ? { questProgress } : {}),
    fleeResult,
    respawnedTo,
    stateUpdates,
  };
}

export function registerSiteRoutes(router: Router): void {
  /**
   * GET /api/v1/combat/sites?page=1&pageSize=10&zoneId=...&mobFamilyId=...&sort=danger
   * List encounter sites for the current player with pagination and filters.
   */
  router.get('/sites', asyncHandler(async (req, res) => {
      const playerId = req.player!.playerId;
      const parsedQuery = listEncounterSitesQuerySchema.safeParse({
        zoneId: req.query.zoneId,
        mobFamilyId: req.query.mobFamilyId,
        sort: req.query.sort,
        page: req.query.page,
        pageSize: req.query.pageSize,
      });
      if (!parsedQuery.success) {
        throw new AppError(400, 'Invalid encounter site query parameters', 'INVALID_QUERY');
      }
      const query = parsedQuery.data;
      const { 'COMBAT_CONSTANTS.ENCOUNTER_TURN_COST': turnCostPerMob } = await getGameNumbers();
      const now = new Date();

      const [filterSiteRows, sites] = await Promise.all([
        prisma.encounterSite.findMany({
          where: { playerId },
          select: {
            zoneId: true,
            mobFamilyId: true,
            discoveredAt: true,
            mobs: true,
            zone: { select: { name: true } },
            mobFamily: { select: { id: true, name: true } },
          },
          orderBy: [{ discoveredAt: 'desc' }],
        }),
        prisma.encounterSite.findMany({
          where: {
            playerId,
            ...(query.zoneId ? { zoneId: query.zoneId } : {}),
            ...(query.mobFamilyId ? { mobFamilyId: query.mobFamilyId } : {}),
          },
          include: {
            zone: { select: { name: true } },
            mobFamily: { select: { id: true, name: true } },
          },
          orderBy: [{ discoveredAt: 'desc' }],
        }),
      ]);

      const activeFilterSites = filterSiteRows.filter((site) => {
        const parsed = parseEncounterSiteMobs(site.mobs);
        if (parsed.length === 0) return false;

        const decayed = applyEncounterSiteDecayInMemory(parsed, site.discoveredAt, now);
        return countEncounterSiteState(decayed.mobs).alive > 0;
      });

      const zoneEntries = new Map(activeFilterSites.map((site) => [site.zoneId, site.zone.name]));
      if (query.zoneId && !zoneEntries.has(query.zoneId)) {
        const player = await prisma.player.findUnique({
          where: { id: playerId },
          select: {
            currentZoneId: true,
            currentZone: { select: { id: true, name: true } },
          },
        });
        if (player?.currentZoneId === query.zoneId && player.currentZone) {
          zoneEntries.set(player.currentZone.id, player.currentZone.name);
        }
      }

      const activeSites: Array<{
        encounterSiteId: string;
        zoneId: string;
        zoneName: string;
        mobFamilyId: string;
        mobFamilyName: string;
        siteName: string;
        size: string;
        totalMobs: number;
        aliveMobs: number;
        defeatedMobs: number;
        decayedMobs: number;
        nextMobTemplateId: string | null;
        nextMobPrefix: string | null;
        nextMobRole: EncounterMobRole | null;
        discoveredAt: string;
        currentRoom: number;
        totalRooms: number;
        roomMobCounts: Array<{ room: number; alive: number; total: number }>;
        currentRoomMobs: Array<{ slot: number; mobTemplateId: string; role: EncounterMobRole; prefix: string | null; status: string }>;
      }> = [];

      for (const site of sites) {
        const decayed = await applyEncounterSiteDecayAndPersist({
          id: site.id,
          playerId: site.playerId,
          discoveredAt: site.discoveredAt,
          mobs: site.mobs,
        }, now);
        if (!decayed) continue;

        const roomNumbers = [...new Set(decayed.mobs.map(m => m.room ?? 1))].sort((a, b) => a - b);
        const roomMobCounts = roomNumbers.map(room => {
          const roomMobs = decayed.mobs.filter(m => (m.room ?? 1) === room);
          return {
            room,
            alive: roomMobs.filter(m => m.status === 'alive').length,
            total: roomMobs.length,
          };
        });

        const currentRoomNumber = site.currentRoom ?? 1;
        // In the order in which they will stand in the fight.
        const currentRoomMobs = getAllAliveMobsInRoom(decayed.mobs, currentRoomNumber).map(m => ({
          slot: m.slot,
          mobTemplateId: m.mobTemplateId,
          role: m.role,
          prefix: m.prefix ?? null,
          status: m.status,
        }));

        activeSites.push({
          encounterSiteId: site.id,
          zoneId: site.zoneId,
          zoneName: site.zone.name,
          mobFamilyId: site.mobFamilyId,
          mobFamilyName: site.mobFamily.name,
          siteName: site.name,
          size: site.size,
          totalMobs: decayed.state.total,
          aliveMobs: decayed.state.alive,
          defeatedMobs: decayed.state.defeated,
          decayedMobs: decayed.state.decayed,
          nextMobTemplateId: decayed.nextMob?.mobTemplateId ?? null,
          nextMobPrefix: decayed.nextMob?.prefix ?? null,
          nextMobRole: decayed.nextMob?.role ?? null,
          discoveredAt: site.discoveredAt.toISOString(),
          currentRoom: currentRoomNumber,
          totalRooms: site.totalRooms ?? roomNumbers.length,
          roomMobCounts,
          currentRoomMobs,
        });
      }

      activeSites.sort((a, b) => {
        if (query.sort === 'danger') {
          if (b.aliveMobs !== a.aliveMobs) return b.aliveMobs - a.aliveMobs;
        }
        return new Date(b.discoveredAt).getTime() - new Date(a.discoveredAt).getTime();
      });

      const total = activeSites.length;
      const offset = (query.page - 1) * query.pageSize;
      const pageItems = activeSites.slice(offset, offset + query.pageSize);

      const allMobTemplateIds = new Set<string>();
      for (const site of pageItems) {
        if (site.nextMobTemplateId) allMobTemplateIds.add(site.nextMobTemplateId);
        for (const mob of site.currentRoomMobs) allMobTemplateIds.add(mob.mobTemplateId);
      }
      const mobTemplateRows = allMobTemplateIds.size > 0
        ? await prisma.mobTemplate.findMany({
            where: { id: { in: [...allMobTemplateIds] } },
            select: { id: true, name: true, hp: true },
          })
        : [];
      const mobTemplateById = new Map(mobTemplateRows.map((row) => [row.id, row]));
      const nextMobNameById = new Map(mobTemplateRows.map((row) => [row.id, row.name]));

      const zones = Array.from(zoneEntries.entries())
        .map(([id, name]) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name));
      const mobFamilies = Array.from(new Map(activeFilterSites.map((site) => [site.mobFamilyId, site.mobFamily.name])).entries())
        .map(([id, name]) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name));

      const modifierCache = new Map<string, { badges: EventModifierBadge[]; mobHpMultiplier: number }>();
      if (pageItems.length > 0) {
        const uniqueZoneIds = [...new Set(pageItems.map((site) => site.zoneId))];
        const [worldEvents, zoneEventEntries] = await Promise.all([
          getActiveWorldWideEvents(),
          Promise.all(uniqueZoneIds.map(async (zoneId) => [
            zoneId,
            await getActiveEventsForZone(zoneId, playerId),
          ] as const)),
        ]);
        const zoneEventsById = new Map(zoneEventEntries);

        for (const site of pageItems) {
          const key = `${site.zoneId}:${site.mobFamilyId}`;
          if (modifierCache.has(key)) continue;

          const zoneEvents = zoneEventsById.get(site.zoneId) ?? [];
          const context = { mobFamilyId: site.mobFamilyId };
          const badges = filterEventModifiers(zoneEvents, worldEvents, context);
          const modifiers = computeZoneModifiers(zoneEvents, worldEvents, context);
          modifierCache.set(key, { badges, mobHpMultiplier: modifiers.mobHpMultiplier });
        }
      }

      res.json({
        encounterSites: pageItems.map((site) => {
          const nextMobName = site.nextMobTemplateId ? nextMobNameById.get(site.nextMobTemplateId) ?? null : null;
          const nextMobDisplayName = nextMobName
            ? formatEncounterMobDisplayName({
                name: nextMobName,
                prefix: site.nextMobPrefix,
                role: site.nextMobRole,
              })
            : null;
          const modifierKey = `${site.zoneId}:${site.mobFamilyId}`;
          const modifiers = modifierCache.get(modifierKey);

          return {
            encounterSiteId: site.encounterSiteId,
            zoneId: site.zoneId,
            zoneName: site.zoneName,
            mobFamilyId: site.mobFamilyId,
            mobFamilyName: site.mobFamilyName,
            siteName: site.siteName,
            size: site.size,
            totalMobs: site.totalMobs,
            aliveMobs: site.aliveMobs,
            defeatedMobs: site.defeatedMobs,
            decayedMobs: site.decayedMobs,
            nextMobTemplateId: site.nextMobTemplateId,
            nextMobName,
            nextMobPrefix: site.nextMobPrefix,
            nextMobRole: site.nextMobRole,
            nextMobDisplayName,
            discoveredAt: site.discoveredAt,
            totalRooms: site.totalRooms,
            currentRoom: site.currentRoom,
            roomMobCounts: site.roomMobCounts,
            currentRoomMobs: site.currentRoomMobs.map(m => {
              const template = mobTemplateById.get(m.mobTemplateId);
              return buildEncounterSiteMobPreview(m, template, modifiers?.mobHpMultiplier ?? 1);
            }),
            eventModifiers: modifiers?.badges ?? [],
            totalTurnCost: site.aliveMobs * turnCostPerMob,
          };
        }),
        pagination: buildPagination(query.page, query.pageSize, total),
        filters: {
          zones,
          mobFamilies,
        },
      });
  }));

  router.use(requireActiveSeason);

  /**
   * POST /api/v1/combat/sites/abandon
   * Abandon encounter sites (optionally by zone).
   */
  router.post('/sites/abandon', asyncHandler(async (req, res) => {
      const playerId = req.player!.playerId;
      const body = abandonSchema.parse(req.body ?? {});

      const result = await prisma.encounterSite.deleteMany({
        where: {
          playerId,
          ...(body.zoneId ? { zoneId: body.zoneId } : {}),
        },
      });

      res.json({ success: true, abandoned: result.count ?? 0 });
  }));

  /**
   * POST /api/v1/combat/sites/:id/abandon
   * Abandon a single encounter site.
   */
  router.post('/sites/:id/abandon', asyncHandler(async (req, res) => {
      const siteId = z.guid().parse(req.params.id);
      const playerId = req.player!.playerId;

      // Clear any in-memory manual combat session
      await clearManualCombatSession(playerId, siteId);

      const result = await prisma.encounterSite.deleteMany({
        where: { id: siteId, playerId },
      });

      // Clear lockout if this was the active site
      await prisma.player.update({
        where: { id: playerId },
        data: { activeEncounterSiteId: null },
      });

      res.json({ success: true, abandoned: result.count ?? 0 });
  }));

  /**
   * POST /api/v1/combat/sites/:id/auto-resolve
   * Auto-resolve the current room of an encounter site using the raid resolver.
   */
  router.post('/sites/:id/auto-resolve', asyncHandler(async (req, res) => {
      const siteId = z.guid().parse(req.params.id);
      const playerId = req.player!.playerId;
      const username = req.player!.username;

      // Set lockout
      await prisma.player.update({ where: { id: playerId }, data: { activeEncounterSiteId: siteId } });

      try {
        const { outcome, rounds, telegraphs, initialMobs, byHand, ...end } = await autoResolveEncounterRoom(playerId, siteId, username);
        res.json({ outcome, rounds, telegraphs, initialMobs, byHand, ...await toFightEndDTO(playerId, end) });
      } finally {
        // Clear lockout when combat resolves (or throws)
        await prisma.player.update({ where: { id: playerId }, data: { activeEncounterSiteId: null } });
      }
  }));

  /**
   * POST /api/v1/combat/sites/:id/start-room
   * Initialize manual combat for the current room of an encounter site.
   */
  router.post('/sites/:id/start-room', asyncHandler(async (req, res) => {
      const siteId = z.guid().parse(req.params.id);
      const playerId = req.player!.playerId;
      const username = req.player!.username;

      // Set lockout
      await prisma.player.update({ where: { id: playerId }, data: { activeEncounterSiteId: siteId } });

      let result: Awaited<ReturnType<typeof startManualEncounterRoom>>;
      try {
        result = await startManualEncounterRoom(playerId, siteId, username);
      } catch (err) {
        // Only a fight that could not be saved frees the player. After a 409 the faster request may have begun this
        // fight, and it needs the lockout.
        if (isManualCombatSessionPersistenceError(err)) {
          await prisma.player.update({ where: { id: playerId }, data: { activeEncounterSiteId: null } }).catch(() => {});
        }
        throw err;
      }

      if ('view' in result) {
        res.json(result.view);
        return;
      }

      // Site was auto-cleared (all remaining rooms decayed) — clear lockout and return
      const { completionRewards, pendingLootSessionId } = result.end;
      await prisma.player.update({ where: { id: playerId }, data: { activeEncounterSiteId: null } });
      const stateUpdates: Record<string, unknown> = { activeEncounterSiteId: null };
      if (completionRewards) {
        await mergeLootIntoStateUpdates(playerId, completionRewards.newItemIds, completionRewards.updatedItemIds, stateUpdates);
      }
      res.json({
        siteAutoCleared: true,
        chestReward: await mapChestRewardDTO(completionRewards),
        ...(pendingLootSessionId ? { pendingLootSessionId } : {}),
        stateUpdates,
      });
  }));

  /**
   * POST /api/v1/combat/sites/:id/round
   * Resolve one round of manual encounter site combat.
   */
  router.post('/sites/:id/round', asyncHandler(async (req, res) => {
      const siteId = z.guid().parse(req.params.id);
      const body = roundSchema.parse(req.body ?? {});
      const playerId = req.player!.playerId;

      let result: Awaited<ReturnType<typeof resolveManualEncounterRound>>;
      try {
        result = await resolveManualEncounterRound(playerId, siteId, body);
      } catch (err) {
        // The room has ended in another request, and so has this fight
        if (isSiteUnavailable(err)) {
          await prisma.player.update({ where: { id: playerId }, data: { activeEncounterSiteId: null } }).catch(() => {});
        }
        throw err;
      }

      const { round, initialMobs, byHand, next, end } = result;
      const siteCleared = end?.outcome === 'site_cleared';
      const roomCleared = siteCleared || end?.outcome === 'cleared';
      if (end) {
        // Clear lockout when combat ends
        await prisma.player.update({ where: { id: playerId }, data: { activeEncounterSiteId: null } });
      }

      res.json({
        roundNumber: round.roundNumber,
        roundLog: round.log,
        // Those that are still standing
        mobStates: round.mobStates.filter(({ alive }) => alive).map((mob) => ({
          ...mob,
          role: initialMobs.find(({ slot }) => slot === mob.slot)?.role,
        })),
        playerState: round.playerState,
        outcome: roomCleared ? 'cleared' : end?.outcome ?? 'ongoing',
        defeated: end?.outcome === 'defeated',
        roomCleared,
        siteCleared,
        byHand,
        ...(end ? await toFightEndDTO(playerId, end) : { ...next, fleeResult: null, respawnedTo: null }),
      });
  }));
}
