import { describe, expect, it, vi } from 'vitest';

vi.mock('@pocketrealm/shared', async () => import('../../../shared/src/index'));

import { calculateHitChance } from '../../../game-engine/src/combat/damageCalculator';
import { FAMILY_REWARD_ITEMS } from '../../../shared/src/constants/achievementDefinitions';
import { EXPEDITION_SHOP_ITEMS } from '../../../shared/src/constants/expeditionDefinitions';
import { JEWELLERY_SETS } from '../../../shared/src/utils/jewellerySets';
import { getAllItemTemplates } from './items';
import { PVP_TARGETS, validateItemTemplates } from './validation';

describe('item seed combat data', () => {
  it('item templates only use supported combat stat keys', () => {
    const invalidItems = validateItemTemplates(getAllItemTemplates())
      .filter((item) => item.errors.some((error) => error.startsWith('unsupported stat keys:')));

    expect(invalidItems).toEqual([]);
  });

  it('ranged weapon templates must provide rangedPower', () => {
    const invalidRangedWeapons = validateItemTemplates(getAllItemTemplates())
      .filter((item) => item.errors.includes('ranged weapon missing rangedPower'));

    expect(invalidRangedWeapons).toEqual([]);
  });

  it.each(EXPEDITION_SHOP_ITEMS)('$name of the expedition shop has a template', ({ id, name, slot, setId }) => {
    const template = getAllItemTemplates().find((item) => item.name === name);

    expect(template).toMatchObject({ id: `expedition_${id}`, itemType: 'armor', slot, setId, sellPrice: 0 });
    expect(Object.keys(template?.baseStats ?? {}).length).toBeGreaterThan(0);
    // Crit stats are fractions, so 0.05 is 5%.
    expect(template?.baseStats.critChance ?? 0).toBeLessThanOrEqual(0.05);
    expect(template?.baseStats.critDamage ?? 0).toBeLessThanOrEqual(0.15);
  });

  it('boss-crafted item templates have target combat stats', () => {
    const templates = new Map(getAllItemTemplates().map((item) => [item.name, item]));
    const wolfsbaneBlade = templates.get('Wolfsbane Blade');
    const alphaPeltChest = templates.get('Alpha Pelt Chest');
    const spiritStaff = templates.get('Spirit Staff');
    const etherealRobes = templates.get('Ethereal Robes');

    expect({
      itemType: wolfsbaneBlade?.itemType,
      slot: wolfsbaneBlade?.slot,
      tier: wolfsbaneBlade?.tier,
      requiredLevel: wolfsbaneBlade?.requiredLevel,
      maxDurability: wolfsbaneBlade?.maxDurability,
    }).toEqual({
      itemType: 'weapon',
      slot: 'main_hand',
      tier: 2,
      requiredLevel: 8,
      maxDurability: 110,
    });
    expect(wolfsbaneBlade?.baseStats).toEqual({ attack: 11, accuracy: 2, critChance: 0.02 });

    expect({
      itemType: alphaPeltChest?.itemType,
      slot: alphaPeltChest?.slot,
      tier: alphaPeltChest?.tier,
      requiredLevel: alphaPeltChest?.requiredLevel,
      maxDurability: alphaPeltChest?.maxDurability,
    }).toEqual({
      itemType: 'armor',
      slot: 'chest',
      tier: 2,
      requiredLevel: 8,
      maxDurability: 120,
    });
    expect(alphaPeltChest?.baseStats).toEqual({ armor: 8, magicDefence: 1, health: 5, dodge: 2 });

    expect({
      itemType: spiritStaff?.itemType,
      slot: spiritStaff?.slot,
      tier: spiritStaff?.tier,
      requiredLevel: spiritStaff?.requiredLevel,
      maxDurability: spiritStaff?.maxDurability,
    }).toEqual({
      itemType: 'weapon',
      slot: 'main_hand',
      tier: 4,
      requiredLevel: 16,
      maxDurability: 130,
    });
    expect(spiritStaff?.baseStats).toEqual({ magicPower: 20, accuracy: 4, critChance: 0.04 });

    expect({
      itemType: etherealRobes?.itemType,
      slot: etherealRobes?.slot,
      tier: etherealRobes?.tier,
      requiredLevel: etherealRobes?.requiredLevel,
      maxDurability: etherealRobes?.maxDurability,
    }).toEqual({
      itemType: 'armor',
      slot: 'chest',
      tier: 4,
      requiredLevel: 16,
      maxDurability: 140,
    });
    expect(etherealRobes?.baseStats).toEqual({ magicDefence: 12, health: 8, dodge: 3 });
  });

  it('gives every item a name of its own', () => {
    const names = getAllItemTemplates().map((item) => item.name);

    expect(names.filter((name, index) => names.indexOf(name) !== index)).toEqual([]);
  });

  it('jewellery with power serves every fighting style', () => {
    const jewellery = getAllItemTemplates().filter((item) => ['ring', 'neck', 'charm'].includes(item.slot ?? ''));

    for (const { name, baseStats } of jewellery) {
      expect(baseStats.rangedPower, name).toBe(baseStats.attack);
      expect(baseStats.magicPower, name).toBe(baseStats.attack);
    }
  });

  it('has every piece of the jewellery sets, and each set has a ring, a necklace and a charm', () => {
    const slots = new Map(getAllItemTemplates().map((item) => [item.name, item.slot]));

    for (const set of JEWELLERY_SETS) {
      expect(new Set(set.pieces.map((name) => slots.get(name))), set.name).toEqual(new Set(['ring', 'neck', 'charm']));
    }
  });

  it('every fighting style can wear the rewards for whole families of mobs', () => {
    const rewards = getAllItemTemplates().filter((item) => item.id.startsWith('achievement_'));

    expect(rewards).toHaveLength(Object.keys(FAMILY_REWARD_ITEMS).length);
    expect(rewards.filter((item) => item.weightClass)).toEqual([]);
  });

  it('defines Vex Aegis off-hand templates', () => {
    const templates = new Map(getAllItemTemplates().map((item) => [item.name, item]));
    const wayfarerAegis = templates.get('Wayfarer Aegis');
    const spiritboundAegis = templates.get('Spiritbound Aegis');

    expect({
      itemType: wayfarerAegis?.itemType,
      weightClass: wayfarerAegis?.weightClass,
      slot: wayfarerAegis?.slot,
      tier: wayfarerAegis?.tier,
      requiredSkill: wayfarerAegis?.requiredSkill,
      requiredLevel: wayfarerAegis?.requiredLevel,
      maxDurability: wayfarerAegis?.maxDurability,
      stackable: wayfarerAegis?.stackable,
      sellPrice: wayfarerAegis?.sellPrice,
    }).toEqual({
      itemType: 'armor',
      weightClass: 'medium',
      slot: 'off_hand',
      tier: 2,
      requiredSkill: null,
      requiredLevel: 8,
      maxDurability: 100,
      stackable: false,
      sellPrice: 0,
    });
    expect(wayfarerAegis?.baseStats).toEqual({ accuracy: 8, armor: 3, health: 5 });

    expect({
      itemType: spiritboundAegis?.itemType,
      weightClass: spiritboundAegis?.weightClass,
      slot: spiritboundAegis?.slot,
      tier: spiritboundAegis?.tier,
      requiredSkill: spiritboundAegis?.requiredSkill,
      requiredLevel: spiritboundAegis?.requiredLevel,
      maxDurability: spiritboundAegis?.maxDurability,
      stackable: spiritboundAegis?.stackable,
      sellPrice: spiritboundAegis?.sellPrice,
    }).toEqual({
      itemType: 'armor',
      weightClass: 'medium',
      slot: 'off_hand',
      tier: 4,
      requiredSkill: null,
      requiredLevel: 16,
      maxDurability: 140,
      stackable: false,
      sellPrice: 0,
    });
    expect(spiritboundAegis?.baseStats).toEqual({ accuracy: 9, armor: 5, health: 6 });
  });

  it('max-dodge PvP loadouts remain evasive but counterable by high-accuracy builds', () => {
    const slotBestDodge = new Map<string, number>();
    const equippableSlots = new Set([
      'main_hand',
      'off_hand',
      'head',
      'chest',
      'legs',
      'boots',
      'gloves',
      'belt',
      'ring',
      'neck',
      'charm',
    ]);

    for (const item of getAllItemTemplates()) {
      const slot = item.slot ?? '';
      if (!equippableSlots.has(slot)) continue;

      const dodge = item.baseStats?.dodge ?? 0;
      slotBestDodge.set(slot, Math.max(slotBestDodge.get(slot) ?? 0, dodge));
    }

    const maxDodgeLoadout = [...slotBestDodge.values()].reduce((sum, dodge) => sum + dodge, 0);
    const uncheckedGlassCannonChance = calculateHitChance('pvp', 35, maxDodgeLoadout + 60).hitChance;
    const dedicatedCounterChance = calculateHitChance('pvp', 95, maxDodgeLoadout + 60).hitChance;

    expect(uncheckedGlassCannonChance).toBeLessThanOrEqual(PVP_TARGETS.uncheckedDodgeHitChanceMax);
    expect(dedicatedCounterChance).toBeGreaterThanOrEqual(PVP_TARGETS.counterBuildHitChanceMin);
  });
});
