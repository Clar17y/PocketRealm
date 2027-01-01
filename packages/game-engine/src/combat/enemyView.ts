import type { Aim, CombatantStats, MobTelegraphEntry } from '@pocketrealm/shared';

interface Enemy {
  id: string;
  hp: number;
  maxHp: number;
  stats: Pick<CombatantStats, 'damageMax'>;
}

/** What a template sees of the other side when it picks a move. */
export interface EnemyView<E extends Enemy = Enemy> {
  /** Only those that are alive */
  enemies: readonly E[];
  /** The moves announced for this round. Those that are not going to hit this player have no expected damage. */
  announcements: readonly Pick<MobTelegraphEntry, 'mobId' | 'damageType' | 'expectedDamage'>[];
  /** Chosen by hand. That goes before the aim. */
  targetId?: string | null;
}

/** Whom an attack on one enemy hits. */
export function pickTarget<E extends Enemy>(
  { enemies, announcements, targetId }: EnemyView<E>,
  aim: Aim = 'weakest',
): E | undefined {
  const chosen = enemies.find(({ id }) => id === targetId);
  if (chosen || enemies.length === 0) return chosen;
  if (aim === 'strongest') {
    return enemies.reduce((top, enemy) => (enemy.stats.damageMax > top.stats.damageMax ? enemy : top));
  }
  const announcing = aim === 'announcing'
    ? enemies.filter(({ id }) => announcements.some(({ mobId }) => mobId === id))
    : [];
  return (announcing.length > 0 ? announcing : enemies)
    .reduce((lowest, enemy) => (enemy.hp < lowest.hp ? enemy : lowest));
}
