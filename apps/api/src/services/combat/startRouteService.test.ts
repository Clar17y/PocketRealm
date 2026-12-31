import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ORIGINAL_GAME_NUMBERS } from '@pocketrealm/shared';

vi.mock('@pocketrealm/game-engine', () => ({
  applyMobEventModifiers: vi.fn((mob: object) => mob),
  applyMobPrefix: vi.fn((mob: object) => ({ ...mob, mobPrefix: null })),
  buildPlayerCombatStats: vi.fn().mockReturnValue({}),
  mobToTemplateCombatant: vi.fn(),
  rollMobPrefix: vi.fn().mockReturnValue(null),
  runTemplateCombat: vi.fn().mockReturnValue({ outcome: 'draw', log: [], potionsConsumed: [] }),
}));
vi.mock('../activityLogService', () => ({ createActivityLog: vi.fn().mockResolvedValue({ id: 'log-1' }) }));
vi.mock('../buffService', () => ({
  applyCombatBuffs: vi.fn(),
  buildCombatBuffBadges: vi.fn().mockReturnValue([]),
  getCombatBuffs: vi.fn().mockResolvedValue({ damageBoost: 0, defenceBoost: 0, durabilityShield: 0 }),
}));
vi.mock('../chatActivityService', () => ({}));
vi.mock('../combatOrchestrationService', () => ({
  applyGuildCombatModifiers: vi.fn(),
  buildPlayerTemplateCombatant: vi.fn(),
  preparePlayerForCombat: vi.fn().mockResolvedValue({ attackSkill: 'melee', progression: {}, potionPool: [], resources: {} }),
}));
vi.mock('../durabilityService', () => ({ degradeEquippedDurability: vi.fn().mockResolvedValue([]) }));
vi.mock('../expeditionLockoutService', () => ({ checkActivityLockout: vi.fn() }));
vi.mock('../gameNumbersService', () => ({ getGameNumbers: vi.fn() }));
vi.mock('../persistedMobService', () => ({ checkPersistedMobReencounter: vi.fn().mockResolvedValue(null) }));
vi.mock('../potionService', () => ({
  deductConsumedPotions: vi.fn().mockResolvedValue({ fullyConsumedIds: [], partiallyConsumedIds: [] }),
}));
vi.mock('../stateUpdateHelpers', () => ({
  buildStateUpdates: vi.fn(),
  fetchItemDTOs: vi.fn().mockResolvedValue([]),
  fetchMaterialTotals: vi.fn(),
}));
vi.mock('../statsService', () => ({ incrementStats: vi.fn() }));
vi.mock('../turnBankService', () => ({
  spendPlayerTurnsTx: vi.fn(async (_tx: unknown, _playerId: string, spent: number) => ({ spent })),
}));
vi.mock('../worldEventService', () => ({
  computeEventSummaries: vi.fn().mockReturnValue([]),
  computeZoneModifiers: vi.fn(),
  getActiveEventsForZone: vi.fn(),
  getActiveWorldWideEvents: vi.fn(),
}));
vi.mock('../zoneExplorationService', () => ({ getExplorationPercent: vi.fn().mockResolvedValue({}) }));
vi.mock('../../utils/routeHelpers', () => ({
  assertCanAct: vi.fn().mockResolvedValue({ currentHp: 100, maxHp: 100 }),
  assertInZone: vi.fn(),
  buildPveCombatOptions: vi.fn(),
  paginationSchema: {},
  serializeXpGrant: vi.fn(),
  toMobTemplate: vi.fn((mob: object) => mob),
  trackAchievements: vi.fn(),
}));

import { mockPrisma } from '../../__test__/setup';
import { createActivityLog } from '../activityLogService';
import { getGameNumbers } from '../gameNumbersService';
import { incrementStats } from '../statsService';
import { spendPlayerTurnsTx } from '../turnBankService';
import { startZoneCombat } from './startRouteService';

const PLAYER = { playerId: 'p1', username: 'Hero' };
const ZONE_ID = '22222222-2222-4222-8222-222222222222';
const MOB_ID = '33333333-3333-4333-8333-333333333333';

describe('startZoneCombat', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.zone.findUnique.mockResolvedValue({ id: ZONE_ID, name: 'Forest Edge' });
    mockPrisma.mobTemplate.findUnique.mockResolvedValue({ id: MOB_ID, zoneId: ZONE_ID, name: 'Rat' });
    mockPrisma.mobFamilyMember.findFirst.mockResolvedValue(null);
  });

  it('takes the shared cost and counts it', async () => {
    vi.mocked(getGameNumbers).mockResolvedValue({ ...ORIGINAL_GAME_NUMBERS, 'COMBAT_CONSTANTS.ENCOUNTER_TURN_COST': 70 });

    const { body } = await startZoneCombat({
      player: PLAYER,
      body: { zoneId: ZONE_ID, mobTemplateId: MOB_ID },
    } as Parameters<typeof startZoneCombat>[0]);

    expect(body).toMatchObject({ turns: { spent: 70 } });
    expect(spendPlayerTurnsTx).toHaveBeenCalledWith(expect.anything(), PLAYER.playerId, 70);
    expect(incrementStats).toHaveBeenCalledWith(PLAYER.playerId, { totalTurnsSpent: 70 });
    expect(createActivityLog).toHaveBeenCalledWith(expect.objectContaining({ turnsSpent: 70 }));
  });
});
