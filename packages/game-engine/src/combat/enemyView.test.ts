import { describe, expect, it } from 'vitest';
import type { Aim } from '@pocketrealm/shared';
import { pickTarget } from './enemyView';

describe('pickTarget', () => {
  const enemy = (id: string, hp: number, damageMax: number) => ({ id, hp, maxHp: 100, stats: { damageMax } });
  const enemies = [enemy('big', 90, 30), enemy('small', 20, 5), enemy('caster', 60, 12), enemy('shaman', 50, 12)];
  const pick = (aim?: Aim, announcing: string[] = [], targetId?: string) => pickTarget({
    enemies, announcements: announcing.map(mobId => ({ mobId })), targetId,
  }, aim)?.id;

  it('takes the one with the least HP', () => {
    expect(pick()).toBe('small');
    expect(pick('weakest', ['big'])).toBe('small');
  });

  it('takes the one that hits hardest', () => {
    expect(pick('strongest', ['small'])).toBe('big');
  });

  it('takes the weakest of those that have announced an attack, or else the weakest of all', () => {
    expect(pick('announcing', ['big', 'caster'])).toBe('caster');
    expect(pick('announcing')).toBe('small');
  });

  it('follows a choice by hand as long as that enemy is there', () => {
    expect(pick('strongest', [], 'shaman')).toBe('shaman');
    expect(pick('strongest', [], 'gone')).toBe('big');
  });

  it('finds nobody among no enemies', () => {
    expect(pickTarget({ enemies: [], announcements: [] })).toBeUndefined();
  });
});
