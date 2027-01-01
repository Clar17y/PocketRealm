import {
  Backpack, Bandage, Crosshair, Droplets, Drum, Footprints, Gem, Heart, Shield, Skull, Sword, Wind,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { DungeonBonusId, DungeonBonusKind } from '@pocketrealm/shared';

export const DUNGEON_BONUS_ICONS: Record<DungeonBonusId, LucideIcon> = {
  keen_edge: Sword,
  hawk_eye: Crosshair,
  giant_slayer: Skull,
  battle_rhythm: Drum,
  stone_skin: Shield,
  stout_heart: Heart,
  light_step: Footprints,
  mending: Bandage,
  second_wind: Wind,
  deep_breath: Droplets,
  treasure_sense: Gem,
  safe_bag: Backpack,
};

export const DUNGEON_BONUS_COLORS: Record<DungeonBonusKind, string> = {
  might: 'text-[var(--rpg-red-light)]',
  guard: 'text-[var(--rpg-blue-light)]',
  fortune: 'text-[var(--rpg-gold)]',
};
