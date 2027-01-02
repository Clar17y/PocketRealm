import { describe, expect, it } from 'vitest';
import { BASE_ACTION_DEFINITIONS } from '@pocketrealm/shared/constants/combatActionDefinitions';
import { getAllItemTemplates } from '../../../../../../packages/database/prisma/seed-data/items';
import { getAllMobTemplates } from '../../../../../../packages/database/prisma/seed-data/mobs';
import { RAID_ROUND_MS, RETURN_MS, ROUND_MS, STAY_MS, timeBeat } from '../beatTiming';
import { isHeroSide, STAGE_FOE, STAGE_HERO, stageAlly } from '../fightStageUtils';
import type { StageMove } from '../fightStageUtils';
import { afterRun } from '../figureMotion';
import { drawLook, sceneOf } from '../stageShow';
import type { Look, Outcome } from './animations.types';
import { lookOf } from './looks';
import { playerLook, weaponKind } from './moveLooks';
import { PixelCanvas } from './pixelCanvas';

const FIGURES = { [STAGE_HERO]: { x: 4, y: 40, size: 64 }, [STAGE_FOE]: { x: 62, y: 40, size: 64 } };
const OUTCOMES: Outcome[] = ['hit', 'miss', 'blocked'];
const WEAPONS = ['Iron Longsword', 'Boar Tusk Mace', 'Maple Longbow', 'Oak Staff'];

/** Plays an animation and counts the pixels of each moment. */
function pixelsOf(move: StageMove, look: Look): number[] {
  const canvas = new PixelCanvas(130, 110);
  const { moves: [timed] } = timeBeat({ key: 1, moves: [move], guarding: [] }, () => look);
  const scene = sceneOf(timed, (id) => FIGURES[id as keyof typeof FIGURES], true);
  if (!scene) throw new Error('Nobody stands on the stage');
  const lastsMs = Math.max(...look.parts.map(([, to]) => to));
  // A whole pixel at a time: byte by byte takes seconds for all monsters.
  const pixels = new Uint32Array(canvas.bytes.buffer);
  return Array.from({ length: Math.ceil(lastsMs / 90) + 1 }, (_, index) => {
    canvas.clear();
    drawLook(canvas, scene, look, index * 90);
    return pixels.reduce((count, pixel) => (pixel === 0 ? count : count + 1), 0);
  });
}

function move(by: string, actionId: string, targetId: string | undefined, outcome: Outcome): StageMove {
  return { by, actionId, label: actionId, targets: targetId ? [{ id: targetId, outcome }] : [], pops: [] };
}

describe('playerLook', () => {
  it('lets every move of a player look different from an unknown one', () => {
    const fallbacks = [true, false].map((hasTarget) => playerLook('not a move', hasTarget, 'Iron Longsword').parts);
    const plain = Object.keys(BASE_ACTION_DEFINITIONS)
      .filter((id) => [true, false].some((hasTarget) => fallbacks.includes(playerLook(id, hasTarget, 'Iron Longsword').parts)));

    expect(plain).toEqual(['normal_attack']);
  });

  it('shoots arrows with a bow, magic with a staff, and swings a sword', () => {
    const stances = ['Maple Longbow', 'Bat Wing Crossbow', 'Oak Staff', "Witch's Sceptre", 'Iron Longsword', undefined]
      .map((weapon) => ['light_attack', 'normal_attack', 'heavy_attack'].map((id) => playerLook(id, true, weapon).stance));

    expect(stances).toEqual([
      ['aim', 'aim', 'aim'], ['aim', 'aim', 'aim'], ['cast', 'cast', 'cast'],
      ['cast', 'cast', 'cast'], ['charge', 'charge', 'charge'], ['charge', 'charge', 'charge'],
    ]);
  });

  it('knows every weapon of the game by the skill that it needs', () => {
    const kinds = { melee: ['sword', 'dagger', 'mace'], ranged: ['bow', 'crossbow'], magic: ['staff'] };
    const weapons = getAllItemTemplates().filter(({ slot }) => slot === 'main_hand');

    expect(weapons.length).toBeGreaterThan(20);
    expect(weapons.filter(({ name, requiredSkill }) => !kinds[requiredSkill as keyof typeof kinds].includes(weaponKind(name)))).toEqual([]);
  });
});

describe('the animations', () => {
  it('let the light of a heal fly to an ally, and stay with a healer who heals themselves', () => {
    const [forAlly, forSelf] = [STAGE_FOE, undefined].map((targetId) => move(STAGE_HERO, 'heal_ally', targetId, 'healed'));
    const [light, own] = [forAlly, forSelf].map((made) => lookOf(made, { name: 'Mira', gear: { main_hand: 'Oak Staff' } }));

    expect([light.stance, own.stance]).toEqual(['cast', 'stay']);
    expect(Math.max(...pixelsOf(forAlly, light))).toBeGreaterThan(20);
  });

  it('draw something for every move of a player and nothing once it is over', () => {
    const broken: string[] = [];
    for (const [id, { category, effect }] of Object.entries(BASE_ACTION_DEFINITIONS)) {
      const isAimed = category === 'offensive' || effect?.isDebuff;
      for (const outcome of isAimed ? OUTCOMES : OUTCOMES.slice(0, 1)) {
        const made = move(STAGE_HERO, id, isAimed ? STAGE_FOE : undefined, outcome);
        const pixels = pixelsOf(made, lookOf(made, { name: 'Ragnar', gear: { main_hand: 'Oak Staff' } }));
        if (pixels.at(-1) !== 0 || Math.max(...pixels) < 20) broken.push(`${id} ${outcome}`);
      }
    }
    expect(broken).toEqual([]);
  });

  it('draw something for every attack and spell of every monster', () => {
    const broken: string[] = [];
    for (const { name, spellPattern } of getAllMobTemplates()) {
      const spells = (Array.isArray(spellPattern) ? spellPattern : []) as { name: string; damage?: number }[];
      const moves = [
        move(STAGE_FOE, 'trash_attack', STAGE_HERO, 'hit'),
        move(STAGE_FOE, 'trash_heavy_blow', STAGE_HERO, 'miss'),
        ...spells.map((spell) => ({
          ...move(STAGE_FOE, `spell_${spell.name}`, spell.damage ? STAGE_HERO : undefined, 'hit'), label: spell.name,
        })),
      ];
      for (const made of moves) {
        if (Math.max(...pixelsOf(made, lookOf(made, { name }))) < 20) broken.push(`${name}: ${made.label}`);
      }
    }
    expect(broken).toEqual([]);
  });
});

describe('a round in a room', () => {
  // A bite is quick, a burst of magic is slow.
  const ANSWERS = ['trash_attack', 'trash_magic_burst', 'trash_attack', 'trash_magic_burst', 'trash_magic_burst'];

  it.each([
    ['a camp', [STAGE_HERO], ROUND_MS],
    ['a raid', [STAGE_HERO, ...['a', 'b', 'c', 'd'].map(stageAlly)], RAID_ROUND_MS],
  ])('has time in %s for five answers, even if everybody strikes two slow blows first', (_, party, roundMs) => {
    const wrong: string[] = [];
    for (const actionId of Object.keys(BASE_ACTION_DEFINITIONS)) {
      for (const weapon of WEAPONS) {
        const own = party.map((by) => move(by, actionId, 'mob 0', 'hit'));
        const answers = ANSWERS.map((id, index) => ({ ...move(`mob ${index}`, id, STAGE_HERO, 'hit'), isAnswer: true }));
        const { moves } = timeBeat(
          { key: 1, moves: [...own, ...own.map((blow) => ({ ...blow, isSecondHit: true })), ...answers], guarding: [] },
          (each) => {
            if (!isHeroSide(each.by)) return lookOf(each, { name: 'Forest Wolf' });
            const look = lookOf(each, { name: 'Ragnar', gear: { main_hand: weapon } });
            return each.isSecondHit ? look : afterRun(look);
          },
          roundMs,
        );
        const landings = moves.filter(({ isAnswer }) => isAnswer).map(({ landsAt }) => landsAt);
        // Whoever ran to the monster is back before something hits them.
        const readyAt = Math.max(...moves.filter(({ isSecondHit }) => isSecondHit)
          .map(({ landsAt, look }) => landsAt + (look.stance === 'charge' ? STAY_MS + RETURN_MS : 0)));
        if (Math.min(...landings) < readyAt || Math.max(...landings) >= roundMs) {
          wrong.push(`${actionId} ${weapon}: ready at ${readyAt}, hit at ${landings.join(' ')}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });
});

describe('lookOf', () => {
  it('lets monsters fight as what they are, whatever stands in front of their name', () => {
    const stances = [
      ['Forest Wolf', 'trash_attack'], ['Goblin Archer', 'trash_attack'], ['Goblin Shaman', 'trash_magic_attack'],
      ['Ferocious Goblin Archer', 'trash_attack'], ['Shaman Forest Wolf', 'trash_attack'],
    ].map(([name, actionId]) => lookOf(move(STAGE_FOE, actionId, STAGE_HERO, 'hit'), { name }).stance);

    expect(stances).toEqual(['charge', 'aim', 'cast', 'aim', 'charge']);
  });

  it('shows what goes on by itself at once, without anybody making a move', () => {
    const { stance, landsMs } = lookOf({ by: STAGE_FOE, label: 'Poison', targets: [{ id: STAGE_FOE, outcome: 'hit' }], pops: [] }, { name: 'Forest Wolf' });

    expect(stance).toBe('stay');
    expect(landsMs).toBeLessThan(100);
  });
});
