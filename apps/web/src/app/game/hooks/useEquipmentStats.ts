import { useMemo } from 'react';
import { getJewellerySetStats, type ItemStats } from '@pocketrealm/shared';
import { useGameNumbers } from '@/hooks/useGameNumbers';
import { isBroken } from '@/lib/brokenGear';
import { numStat } from '@/lib/statFormat';
import type { GameControllerState } from '../renderers/gameScreenRenderer.types';

export interface EquipmentStats {
  attack: number;
  defence: number;
  magicDefence: number;
  hp: number;
  dodge: number;
  accuracy: number;
  magicPower: number;
  rangedPower: number;
  luck: number;
  critChance: number;
  critDamage: number;
}

/** What the gear of a player adds, with the bonus of a jewellery set. */
export function useEquipmentStats(equipment: GameControllerState['equipment']): EquipmentStats {
  const gameNumbers = useGameNumbers();

  return useMemo(() => {
    const worn = equipment.flatMap(({ item }) => (item && !isBroken(item) ? [item] : []));
    const sources: Array<Record<string, unknown> | null> = [
      ...worn.flatMap((item) => [item.template.baseStats, item.bonusStats]),
      { ...getJewellerySetStats(worn.map((item) => item.template.name), gameNumbers) },
    ];
    const sum = (stat: keyof ItemStats) => sources.reduce((total, source) => total + (numStat(source?.[stat]) ?? 0), 0);

    return {
      attack: sum('attack'),
      defence: sum('armor'),
      magicDefence: sum('magicDefence'),
      hp: sum('health'),
      dodge: sum('dodge'),
      accuracy: sum('accuracy'),
      magicPower: sum('magicPower'),
      rangedPower: sum('rangedPower'),
      luck: sum('luck'),
      critChance: sum('critChance'),
      critDamage: sum('critDamage'),
    };
  }, [equipment, gameNumbers]);
}
