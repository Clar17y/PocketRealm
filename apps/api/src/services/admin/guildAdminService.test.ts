import { describe, expect, it, vi } from 'vitest';
import { ORIGINAL_GAME_NUMBERS } from '@pocketrealm/shared';

vi.mock('../gameNumbersService', () => ({ getGameNumbers: vi.fn() }));
vi.mock('../inventoryService', () => ({ addStackableItemTx: vi.fn() }));
vi.mock('./adminAuditService', () => ({ adminAudit: vi.fn() }));

import { mockPrisma } from '../../__test__/setup';
import { getGameNumbers } from '../gameNumbersService';
import { fillAdminExpedition } from './guildAdminService';

describe('fillAdminExpedition', () => {
  it('creates bots five levels above the raid level that is set now', async () => {
    vi.mocked(getGameNumbers).mockResolvedValue({
      ...ORIGINAL_GAME_NUMBERS,
      'EXPEDITION_CONSTANTS.LEVEL_REQUIREMENT_BY_TIER.1': 15,
    });
    mockPrisma.guildMember.findUnique.mockResolvedValue({ guildId: 'guild-1' });
    mockPrisma.guildExpedition.findFirst.mockResolvedValue({ id: 'expedition-1', tier: 1, members: [{}, {}, {}, {}] });
    mockPrisma.player.create.mockResolvedValue({ id: 'bot-1', accountId: 'account-1' });
    mockPrisma.combatTemplate.create.mockResolvedValue({ id: 'template-1' });

    const result = await fillAdminExpedition('admin-1');

    expect(result).toMatchObject({ botsCreated: 1, totalParticipants: 5 });
    expect(mockPrisma.player.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ isBot: true, characterLevel: 20 }),
    });
  });
});
