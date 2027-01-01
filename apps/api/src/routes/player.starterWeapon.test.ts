import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/statsService', () => ({ incrementStats: vi.fn() }));
vi.mock('../services/achievementService', () => ({
  checkAchievements: vi.fn().mockResolvedValue([]),
  emitAchievementNotifications: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../services/equipmentService', () => ({ ensureEquipmentSlots: vi.fn() }));
vi.mock('../services/attributesService', () => ({
  allocateAttributePoints: vi.fn(),
  getPlayerProgressionState: vi.fn(),
  normalizePlayerAttributes: vi.fn((a: any) => a),
}));
vi.mock('../services/starterKitService', () => ({ claimStarterWeapon: vi.fn() }));
vi.mock('../middleware/auth', () => ({
  authenticate: vi.fn((_req: any, _res: any, next: any) => next()),
}));

import '../__test__/setup';
import { TUTORIAL_STEP_COMBAT } from '@pocketrealm/shared';
import { claimStarterWeapon } from '../services/starterKitService';
import { playerRouter } from './player';

function findHandler(method: string, path: string) {
  const layer = (playerRouter as any).stack.find(
    (l: any) => l.route?.path === path && l.route?.methods[method],
  );
  if (!layer) throw new Error(`No ${method.toUpperCase()} ${path} handler found`);
  const handlers = layer.route.stack.map((s: any) => s.handle);
  return handlers[handlers.length - 1];
}

function mockRes() {
  const res: any = {};
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res;
}

describe('POST /starter-weapon', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('answers with the weapon and the step that comes next', async () => {
    vi.mocked(claimStarterWeapon).mockResolvedValue({ itemId: 'item-1', tutorialStep: TUTORIAL_STEP_COMBAT });
    const req = { player: { playerId: 'p1' }, body: { weaponType: 'melee' } } as any;
    const res = mockRes();

    await findHandler('post', '/starter-weapon')(req, res, vi.fn());

    expect(claimStarterWeapon).toHaveBeenCalledWith('p1', 'melee');
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      itemId: 'item-1',
      weaponType: 'melee',
      tutorialStep: TUTORIAL_STEP_COMBAT,
    });
  });

  it('rejects invalid weapon type', async () => {
    const req = { player: { playerId: 'p1' }, body: { weaponType: 'axe' } } as any;
    const next = vi.fn();

    await findHandler('post', '/starter-weapon')(req, mockRes(), next);

    expect(next).toHaveBeenCalled();
    expect(claimStarterWeapon).not.toHaveBeenCalled();
  });
});
