import { describe, expect, it } from 'vitest';
import { DUNGEON_BONUSES } from '@pocketrealm/shared';
import { getDungeonFloorRole, rollDungeonBonusOffer, rollDungeonFloor, type DungeonFamily } from './dungeonFloor';

const SPIDERS: DungeonFamily = {
  id: 'spiders',
  members: [
    { mobTemplateId: 'spiderling', role: 'trash' },
    { mobTemplateId: 'wolf-spider', role: 'trash' },
    { mobTemplateId: 'widow', role: 'elite' },
    { mobTemplateId: 'brood-mother', role: 'mini_boss' },
    { mobTemplateId: 'raid-spider', role: 'expedition_trash' },
  ],
};
const ONLY_IN_RAIDS: DungeonFamily = {
  id: 'dragons',
  members: [{ mobTemplateId: 'dragon', role: 'expedition_boss' }],
};

/** Always the same number, so that a test knows what is picked */
const always = (value: number) => () => value;

describe('getDungeonFloorRole', () => {
  it('puts an elite on every fifth floor and a mini-boss on every tenth', () => {
    expect([1, 4, 5, 9, 10, 15, 20].map(getDungeonFloorRole))
      .toEqual(['trash', 'trash', 'elite', 'trash', 'mini_boss', 'elite', 'mini_boss']);
  });
});

describe('rollDungeonFloor', () => {
  it('has two to four ordinary monsters of one family', () => {
    expect(rollDungeonFloor(1, [SPIDERS], always(0))?.mobs.map((mob) => mob.mobTemplateId))
      .toEqual(['spiderling', 'spiderling']);
    expect(rollDungeonFloor(1, [SPIDERS], always(0.99))?.mobs.map((mob) => mob.mobTemplateId))
      .toEqual(['wolf-spider', 'wolf-spider', 'wolf-spider', 'wolf-spider']);
  });

  it('adds the leader of the family to one or two others', () => {
    const elite = rollDungeonFloor(5, [SPIDERS], always(0))!;
    expect(elite.mobs.map(({ slot, mobTemplateId, role }) => ({ slot, mobTemplateId, role }))).toEqual([
      { slot: 0, mobTemplateId: 'spiderling', role: 'trash' },
      { slot: 1, mobTemplateId: 'widow', role: 'elite' },
    ]);

    const miniBoss = rollDungeonFloor(10, [SPIDERS], always(0.99))!;
    expect(miniBoss.mobs.map((mob) => mob.mobTemplateId)).toEqual(['wolf-spider', 'wolf-spider', 'brood-mother']);
  });

  it('knows a mini-boss that the database still calls a boss', () => {
    const family = { id: 'rats', members: [{ mobTemplateId: 'rat', role: 'trash' }, { mobTemplateId: 'rat-king', role: 'boss' }] };
    expect(rollDungeonFloor(10, [family], always(0))?.mobs.at(-1))
      .toMatchObject({ mobTemplateId: 'rat-king', role: 'mini_boss' });
  });

  it('lets an ordinary monster lead a family that has no leader', () => {
    const family = { id: 'bats', members: [{ mobTemplateId: 'bat', role: 'trash' }] };
    expect(rollDungeonFloor(10, [family], always(0))?.mobs.at(-1))
      .toMatchObject({ mobTemplateId: 'bat', role: 'mini_boss' });
  });

  it('leaves out families that only live in raids', () => {
    expect(rollDungeonFloor(1, [ONLY_IN_RAIDS, SPIDERS], always(0))?.mobFamilyId).toBe('spiders');
    expect(rollDungeonFloor(1, [ONLY_IN_RAIDS])).toBeNull();
  });
});

describe('rollDungeonBonusOffer', () => {
  it('offers one bonus of each kind', () => {
    for (const roll of [0, 0.5, 0.99]) {
      expect(rollDungeonBonusOffer(always(roll)).map((id) => DUNGEON_BONUSES[id].kind))
        .toEqual(['might', 'guard', 'fortune']);
    }
  });
});
