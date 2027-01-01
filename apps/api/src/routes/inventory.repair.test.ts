import { beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

vi.mock('../services/turnBankService', () => ({ spendPlayerTurnsTx: vi.fn().mockResolvedValue({ spent: 50 }) }));
vi.mock('../services/guildUpgradeService', () => ({
  getPlayerGuildModifiers: vi.fn().mockResolvedValue({ repairCostReduction: 0 }),
}));
vi.mock('../services/equipmentService', () => ({ invalidateEquipmentCache: vi.fn() }));
vi.mock('../services/stateUpdateHelpers', () => ({
  buildStateUpdates: vi.fn().mockResolvedValue({ gold: 0 }),
  fetchInventoryMeta: vi.fn(),
  fetchItemDTOs: vi.fn().mockResolvedValue([]),
  fetchMaterialTotals: vi.fn(),
}));

import { mockPrisma } from '../__test__/setup';
import { errorHandler } from '../middleware/errorHandler';
import { generateAccessToken } from '../middleware/auth';
import { inventoryRouter } from './inventory';

const itemId = '11111111-1111-4111-8111-111111111111';

function repair() {
  const app = express();
  app.use(express.json());
  app.use(inventoryRouter);
  app.use(errorHandler);
  const token = generateAccessToken({
    accountId: 'account-1',
    playerId: 'player-1',
    username: 'hero',
    seasonId: null,
    role: 'player',
  });
  return request(app).post('/repair').set('Authorization', `Bearer ${token}`).send({ itemId });
}

describe('POST /repair', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.player.update.mockResolvedValue({});
  });

  it('repairs the piece as it is once the player is held, because an attack can wear it off meanwhile', async () => {
    mockPrisma.item.findUnique.mockImplementation(async () => ({
      id: itemId,
      ownerId: 'player-1',
      rarity: 'common',
      currentDurability: mockPrisma.$queryRaw.mock.calls.length > 0 ? 49 : 50,
      maxDurability: 100,
      template: { name: 'Sword', itemType: 'weapon', maxDurability: 100, tier: 1 },
    }));
    mockPrisma.item.updateMany.mockResolvedValue({ count: 1 });

    const { status, body } = await repair();

    expect(status).toBe(200);
    expect(body).toMatchObject({ repaired: true, itemId, turnCost: 50 });
    expect(mockPrisma.$queryRaw.mock.calls.map(([, held]: unknown[]) => held)).toEqual([['player-1']]);
    expect(mockPrisma.item.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: itemId, ownerId: 'player-1', currentDurability: 49, maxDurability: 100 },
    }));
  });
});
