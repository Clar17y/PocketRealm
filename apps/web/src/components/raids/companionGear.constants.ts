import type { CompanionRole, WornGear } from '@pocketrealm/shared';

/** What the companions wear on the stage: equipment that players can find as well, except for the axe. */
const COMPANION_GEAR: Record<string, WornGear> = {
  torvin: {
    main_hand: 'Iron Longsword',
    off_hand: 'Heartwood Shield',
    head: 'Tin Plate Helm',
    chest: 'Tin Plate Cuirass',
    legs: 'Tin Plate Greaves',
    boots: 'Iron Boots',
    gloves: 'Iron Gauntlets',
  },
  ysolde: {
    main_hand: 'Maple Staff',
    head: 'Silk Hood',
    chest: 'Silk Robe',
    legs: 'Woven Pants',
    boots: 'Fae Silk Slippers',
    gloves: 'Fae Silk Gloves',
  },
  tamsin: {
    main_hand: 'Maple Longbow',
    head: 'Croc Scale Cap',
    chest: 'Croc Scale Vest',
    legs: 'Croc Scale Leggings',
    boots: 'Croc Scale Boots',
    gloves: 'Croc Scale Gloves',
  },
  corvin: {
    main_hand: 'Elderwood Staff',
    head: 'Arcanist Circlet',
    chest: 'Spectral Robe',
    legs: 'Spectral Pants',
    boots: 'Spectral Slippers',
    gloves: 'Spectral Gloves',
  },
  ragna: {
    main_hand: 'Coldiron Axe',
    head: 'Copper Helm',
    chest: 'Copper Chainmail',
    legs: 'Warg Hide Leggings',
    boots: 'Warg Hide Boots',
    gloves: 'Tuskhide Pauldrons',
  },
  nim: {
    main_hand: 'Lich Staff',
    head: 'Cursed Hood',
    chest: 'Cursed Garb',
    legs: 'Cursed Pants',
    boots: 'Cursed Slippers',
    gloves: 'Cursed Gloves',
  },
};

/** Somebody who has no clothes here yet borrows those of a companion with the same role. */
const LENDERS: Record<CompanionRole, string> = { tank: 'torvin', healer: 'ysolde', damage: 'ragna' };

export function companionGear(id: string, role: CompanionRole): WornGear {
  return COMPANION_GEAR[id] ?? COMPANION_GEAR[LENDERS[role]];
}
