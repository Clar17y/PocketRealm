import { PrismaClient } from '@prisma/client';
import { afterAll, describe, expect, it } from 'vitest';
import { isLocal, rolledBack, type Database } from './direct/__test__/database';

/** Needs a migrated database on this machine in DATABASE_URL and leaves nothing behind. */
describe.skipIf(!isLocal)('a road scene that waits for a decision', () => {
  const prisma = new PrismaClient();
  afterAll(() => prisma.$disconnect());

  /** The scenes of two players in the woods, after something has happened. */
  const scenesAfter = (happen: (db: Database) => Promise<unknown>) => rolledBack(prisma, async (db) => {
    await db.account.create({ data: { id: 'account', email: 'road.scenes@example.test', passwordHash: 'hash' } });
    await db.zone.createMany({ data: ['woods', 'town'].map((id) => ({ id, name: id, difficulty: 1, travelCost: 1 })) });
    await db.roadScene.createMany({ data: ['test_bridge', 'test_kettle'].map((key) => ({ key, title: key, text: key, options: [] })) });
    await db.player.createMany({
      data: ['ann', 'ben'].map((id) => ({ id, username: `${id} on the road`, accountId: 'account', currentZoneId: 'woods' })),
    });
    await db.playerRoadScene.createMany({
      data: [
        { playerId: 'ann', sceneKey: 'test_bridge', zoneId: 'woods', choice: 'pay', chosenAt: new Date() },
        { playerId: 'ann', sceneKey: 'test_kettle', zoneId: 'woods' },
        { playerId: 'ben', sceneKey: 'test_kettle', zoneId: 'woods' },
      ],
    });
    await happen(db);
    const scenes = await db.playerRoadScene.findMany({
      where: { playerId: { in: ['ann', 'ben'] } },
      orderBy: [{ playerId: 'asc' }, { sceneKey: 'asc' }],
    });
    return scenes.map(({ playerId, sceneKey }) => `${playerId}: ${sceneKey}`);
  });
  const go = (to: string) => (db: Database) => db.player.update({ where: { id: 'ann' }, data: { currentZoneId: to } });

  it('is over as soon as its player leaves the zone', async () => {
    expect(await scenesAfter(go('town'))).toEqual(['ann: test_bridge', 'ben: test_kettle']);
  });

  it('stays as long as its player stays', async () => {
    expect(await scenesAfter(go('woods'))).toEqual(['ann: test_bridge', 'ann: test_kettle', 'ben: test_kettle']);
  });

  it('is over, too, if the player is moved by a server without rights to the scenes', async () => {
    expect(await scenesAfter(async (db) => {
      await db.$executeRaw`CREATE ROLE road_scene_stranger`;
      await db.$executeRaw`GRANT SELECT, UPDATE ON players TO road_scene_stranger`;
      await db.$executeRaw`SET LOCAL ROLE road_scene_stranger`;
      // The trigger has the rights of the owner, so it must not take this table for the real one.
      await db.$executeRaw`CREATE TEMPORARY TABLE player_road_scenes (player_id text, choice text)`;
      await db.$executeRaw`UPDATE players SET current_zone_id = 'town' WHERE id = 'ann'`;
      await db.$executeRaw`RESET ROLE`;
    })).toEqual(['ann: test_bridge', 'ben: test_kettle']);
  });
});
