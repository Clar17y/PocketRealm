import { HeartPulse, Shield, Swords, type LucideIcon } from 'lucide-react';
import type { CompanionRole } from '@pocketrealm/shared';

export const COMPANION_ROLES: Record<CompanionRole, { label: string; color: string; Icon: LucideIcon }> = {
  tank: { label: 'Tank', color: 'var(--rpg-blue-light)', Icon: Shield },
  healer: { label: 'Healer', color: 'var(--rpg-green-light)', Icon: HeartPulse },
  damage: { label: 'Damage', color: 'var(--rpg-red)', Icon: Swords },
};
