/**
 * Draws the hero of the fight screen in every piece of equipment, one file per item.
 *
 *   npx tsx scripts/hero-gear/build.ts
 *
 * outfits.png holds the hero in four outfits (linen, plate, leather, robe) and two poses (standing, striking).
 * slots.png says for each of those pixels which slot it belongs to (red) and whether it stays as it is, takes the
 * main colour of the worn item or its second colour (green). Both colours come from the picture of the item.
 * Weapons and shields are the item's own picture, shrunk and put into the hands.
 *
 * After adding an item to the seed data and its picture to public/assets/items, run this again. A weapon or shield
 * also needs an entry in WEAPONS or SHIELDS. What the companions in the raids wear is in
 * apps/web/src/components/raids/companionGear.constants.ts.
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { heroGearSrc, itemImageSrc } from '../../apps/web/src/lib/assets';
import { getAllItemTemplates } from '../../packages/database/prisma/seed-data/items';

type Rgb = [number, number, number];
type Point = [number, number];
type Outfit = 'linen' | 'plate' | 'leather' | 'robe';
type Slot = 'head' | 'chest' | 'gloves' | 'legs' | 'boots';

const PUBLIC = path.join(__dirname, '../../apps/web/public');

/** One frame. The soles stand on row 76, the body is centred on column 32, the rest is room for the weapon. */
const WIDTH = 96;
const HEIGHT = 80;
const FRAMES = ['stand', 'strike', 'guard'] as const;
/** Which row of outfits.png a frame uses: the hero guards as he stands, only weapon and shield move. */
const ROW = { stand: 0, strike: 1, guard: 0 };

const COLUMN: Record<Outfit, number> = { linen: 0, plate: 1, leather: 2, robe: 3 };
const SLOT_CODE: Record<Slot, number> = { head: 40, chest: 80, gloves: 120, legs: 200, boots: 240 };
const MAIN = 100;
const TRIM = 200;
/** Rings, necklaces, charms and backpacks can't be seen on the hero. */
const DRAWN_SLOTS = new Set(['main_hand', 'off_hand', 'belt', ...Object.keys(SLOT_CODE)]);

/** The cut of a piece follows its weight, except for these. */
const CUT_OF_WEIGHT: Record<string, Outfit> = { heavy: 'plate', medium: 'leather', light: 'robe' };
const CUT: Record<string, Outfit> = {
  'Woven Tunic': 'linen',
  'Fleshknit Vest': 'leather',
  'Sharpshooter Hood': 'robe',
  'Echolocation Helm': 'plate',
  'Chitin Gauntlets': 'plate',
  'Fae Silk Gloves': 'leather',
  'Cursed Gloves': 'leather',
  'Spectral Gloves': 'leather',
  "Ratcatcher's Gloves": 'leather',
  'Bat Wing Boots': 'leather',
  'Venomweave Boots': 'leather',
  'Featherstep Boots': 'leather',
};

type Family = 'grey' | 'red' | 'brown' | 'green' | 'blue' | 'purple';
interface Colours<T> { main: T[]; trim: T[] }

/** Items, by the start of their name, whose most common colours are not the ones that strike the eye. */
const COLOURS: Record<string, Colours<Family>> = {
  Mithril: { main: ['blue', 'grey'], trim: ['brown'] },
  'Dark Iron': { main: ['grey'], trim: ['red', 'brown'] },
  'Croc Scale': { main: ['green'], trim: ['brown', 'grey'] },
  'Naga Scale': { main: ['blue'], trim: ['red', 'brown'] },
  'Cursed Garb': { main: ['purple'], trim: ['green'] },
  Vanguard: { main: ['grey'], trim: ['brown'] },
  'Sharpshooter Hood': { main: ['green', 'grey'], trim: ['brown'] },
  'Sharpshooter Vest': { main: ['green', 'grey'], trim: ['brown'] },
  'Sharpshooter Leggings': { main: ['green', 'grey'], trim: ['brown'] },
  Arcanist: { main: ['purple'], trim: ['brown'] },
};
/** Takes the colours of another piece of its set, because its blue plume is larger than the steel. */
const COLOURED_LIKE: Record<string, string> = { 'Vanguard Helm': 'Vanguard Cuirass' };

/** Worn on the hair: the picture of the item itself. */
const CROWNS = new Set(["Goblin King's Crown", "Goblin Hoarder's Crown"]);
const CROWN = { scale: 0.32, stand: { at: [33, 20], turn: 0 }, strike: { at: [47, 28], turn: -12 } };
/** A band around the hair. */
const CIRCLETS = new Set(['Arcanist Circlet']);
const CIRCLET = {
  stand: { from: [27, 24], to: [40, 23] },
  strike: { from: [41, 32], to: [55, 33] },
};
const BELT = {
  stand: { left: 25, right: 38, top: 44, buckle: [33, 36] },
  strike: { left: 32, right: 43, top: 52, buckle: [39, 42] },
};

interface Weapon {
  /** Degrees above the line to the opponent, per frame. */
  hold: keyof typeof HOLDS;
  /** In the picture of the item, 64 x 64: where the hand holds it, and its tip. */
  grip: Point;
  tip: Point;
  /** From hand to tip on the hero, who is 61 high. */
  reach: number;
  mirror?: boolean;
}
const HOLDS = {
  blade: { stand: 62, strike: 6, guard: 112 },
  staff: { stand: 86, strike: 24, guard: 64 },
  bow: { stand: 74, strike: 90, guard: 74 },
  crossbow: { stand: 38, strike: 0, guard: 62 },
};
const HAND: Record<(typeof FRAMES)[number], Point> = { stand: [47, 35], strike: [62, 49], guard: [47, 35] };

const WEAPONS: Record<string, Weapon> = {
  'Wooden Sword': { hold: 'blade', grip: [19, 46], tip: [51, 8], reach: 27 },
  "Kessa's Training Sword": { hold: 'blade', grip: [19, 46], tip: [51, 8], reach: 27 },
  'Copper Dagger': { hold: 'blade', grip: [19, 45], tip: [51, 11], reach: 18 },
  'Tin Sword': { hold: 'blade', grip: [31, 50], tip: [31, 7], reach: 27 },
  'Boar Tusk Mace': { hold: 'blade', grip: [47, 48], tip: [20, 11], reach: 25 },
  'Wolfsbane Blade': { hold: 'blade', grip: [18, 44], tip: [53, 4], reach: 29 },
  'Iron Longsword': { hold: 'blade', grip: [31, 50], tip: [31, 3], reach: 31 },
  'Crawler Fang Blade': { hold: 'blade', grip: [24, 48], tip: [35, 5], reach: 25 },
  'Dark Iron Greatsword': { hold: 'blade', grip: [14, 49], tip: [58, 5], reach: 34 },
  'Hydra Fang Sabre': { hold: 'blade', grip: [49, 46], tip: [5, 5], reach: 31, mirror: true },
  'Mithril Blade': { hold: 'blade', grip: [31, 51], tip: [31, 4], reach: 30 },
  "Bandit Lord's Blade": { hold: 'blade', grip: [18, 46], tip: [59, 3], reach: 31 },
  'Oak Staff': { hold: 'staff', grip: [31, 38], tip: [32, 3], reach: 31 },
  "Kessa's Training Staff": { hold: 'staff', grip: [31, 38], tip: [32, 3], reach: 31 },
  'Maple Staff': { hold: 'staff', grip: [31, 38], tip: [31, 3], reach: 31 },
  'Goblin Hex Staff': { hold: 'staff', grip: [31, 38], tip: [31, 3], reach: 31 },
  'Elderwood Staff': { hold: 'staff', grip: [31, 38], tip: [31, 5], reach: 30 },
  'Fae Crystal Staff': { hold: 'staff', grip: [31, 38], tip: [31, 5], reach: 30 },
  'Crystal Staff': { hold: 'staff', grip: [31, 40], tip: [31, 5], reach: 31 },
  "Witch's Sceptre": { hold: 'staff', grip: [31, 44], tip: [31, 7], reach: 25 },
  'Spirit Staff': { hold: 'staff', grip: [31, 40], tip: [31, 4], reach: 31 },
  'Lich Staff': { hold: 'staff', grip: [31, 40], tip: [31, 4], reach: 31 },
  'Ancient Staff': { hold: 'staff', grip: [31, 39], tip: [31, 3], reach: 31 },
  'Oak Shortbow': { hold: 'bow', grip: [39, 37], tip: [55, 15], reach: 18 },
  "Kessa's Training Bow": { hold: 'bow', grip: [39, 37], tip: [55, 15], reach: 18 },
  'Maple Longbow': { hold: 'bow', grip: [34, 34], tip: [34, 4], reach: 23 },
  'Willow Warbow': { hold: 'bow', grip: [35, 29], tip: [58, 1], reach: 23 },
  'Harpy Talon Bow': { hold: 'bow', grip: [25, 33], tip: [25, 5], reach: 20, mirror: true },
  'Bogwood Longbow': { hold: 'bow', grip: [36, 32], tip: [36, 3], reach: 23 },
  'Wraith Bow': { hold: 'bow', grip: [34, 31], tip: [26, 3], reach: 22 },
  'Ancient Bow': { hold: 'bow', grip: [28, 33], tip: [28, 3], reach: 23, mirror: true },
  'Bat Wing Crossbow': { hold: 'crossbow', grip: [26, 32], tip: [58, 31], reach: 20 },
};
/** Only a companion in the raids carries it. It is no item, so its picture lies next to this script. */
const COMPANION_WEAPONS: Record<string, Weapon & { file: string }> = {
  'Coldiron Axe': { file: 'coldiron-axe.png', hold: 'blade', grip: [30, 50], tip: [30, 5], reach: 30 },
};

const SHIELD_AT: Record<(typeof FRAMES)[number], Point> = { stand: [21, 46], strike: [31, 49], guard: [34, 43] };
/** How far each shield is shrunk. */
const SHIELDS: Record<string, number> = {
  'Wayfinder Buckler': 0.29,
  'Wayfarer Aegis': 0.35,
  'Heartwood Shield': 0.42,
  'Hydra Scale Shield': 0.47,
  'Spiritbound Aegis': 0.38,
  'Ironbark Shield': 0.42,
  'Mithril Bulwark': 0.45,
  'Naga Scale Buckler': 0.33,
  'Fae Orb': 0.27,
  'Cursed Grimoire': 0.28,
  'Spectral Grimoire': 0.28,
};

const BLACK: Rgb = [0x0a, 0x0a, 0x0c];
function luma([r, g, b]: Rgb): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

class Picture {
  constructor(readonly width: number, readonly height: number, readonly data = Buffer.alloc(width * height * 4)) {}

  static async read(file: string, step = 1): Promise<Picture> {
    const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const picture = new Picture(info.width / step, info.height / step);
    for (let y = 0; y < picture.height; y++) {
      for (let x = 0; x < picture.width; x++) {
        const from = (y * step * info.width + x * step) * 4;
        data.copy(picture.data, (y * picture.width + x) * 4, from, from + 4);
      }
    }
    return picture;
  }

  get(x: number, y: number): Rgb | null {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return null;
    const at = (Math.floor(y) * this.width + Math.floor(x)) * 4;
    return this.data[at + 3] > 127 ? [this.data[at], this.data[at + 1], this.data[at + 2]] : null;
  }

  set(x: number, y: number, colour: Rgb): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    this.data.set([...colour, 255], (y * this.width + x) * 4);
  }
}

/** Colours of the same kind, so that steel, wood and gold do not mix. */
function familyOf([r, g, b]: Rgb): Family {
  const max = Math.max(r, g, b);
  const chroma = max - Math.min(r, g, b);
  if (chroma < 30) return 'grey';
  const hue = (max === r ? ((g - b) / chroma + 6) % 6 : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4) * 60;
  if (hue < 14 || hue >= 330) return 'red';
  if (hue < 65) return 'brown';
  if (hue < 170) return 'green';
  return hue < 255 ? 'blue' : 'purple';
}

/** The pixels of an item's most common and second most common kind of colour, each from dark to light. */
function coloursOf(name: string, picture: Picture): Colours<Rgb> {
  const pixels: Rgb[] = [];
  for (let y = 0; y < picture.height; y++) {
    for (let x = 0; x < picture.width; x++) {
      const colour = picture.get(x, y);
      if (colour && luma(colour) >= 20) pixels.push(colour);
    }
  }
  pixels.sort((a, b) => luma(a) - luma(b));
  const pick = (families: Family[]) => pixels.filter((colour) => families.includes(familyOf(colour)));

  const known = Object.entries(COLOURS).find(([start]) => name.startsWith(start))?.[1];
  const [first, second] = [...new Set(pixels.map(familyOf))].sort((a, b) => pick([b]).length - pick([a]).length);
  const main = pick(known?.main ?? [first]);
  const trim = pick(known?.trim ?? [second]);
  // An item of one colour gets lighter edges instead.
  return { main, trim: trim.length > pixels.length * 0.05 ? trim : main.slice(Math.floor(main.length * 0.7)) };
}

const outfits = Picture.read(path.join(__dirname, 'outfits.png'));
const slots = Picture.read(path.join(__dirname, 'slots.png'));

function newStrip(): Picture {
  return new Picture(WIDTH * FRAMES.length, HEIGHT);
}

/** The piece of an outfit that covers a slot, in the colours of an item or as it is. */
async function drawPiece(strip: Picture, outfit: Outfit, slot: Slot, colours?: Colours<Rgb>): Promise<void> {
  const [drawn, map] = await Promise.all([outfits, slots]);
  for (const [frame, pose] of FRAMES.entries()) {
    const pixels: { x: number; y: number; colour: Rgb; kind: number }[] = [];
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        const at: Point = [COLUMN[outfit] * WIDTH + x, ROW[pose] * HEIGHT + y];
        const colour = drawn.get(...at);
        const [code, kind] = map.get(...at) ?? [0, 0];
        if (colour && code === SLOT_CODE[slot]) pixels.push({ x, y, colour, kind });
      }
    }
    for (const kind of [MAIN, TRIM]) {
      const from = colours && (kind === MAIN ? colours.main : colours.trim);
      if (!from) continue;
      // The darkest pixel of the outfit takes the darkest colour of the item, and so on up to the lightest.
      const part = pixels.filter((pixel) => pixel.kind === kind).sort((a, b) => luma(a.colour) - luma(b.colour));
      part.forEach((pixel, rank) => { pixel.colour = from[Math.floor((rank / part.length) * from.length)]; });
    }
    for (const { x, y, colour } of pixels) strip.set(frame * WIDTH + x, y, colour);
  }
}

/** A picture, shrunk and turned, with `from` on `to`. Its edge gets the black line of all figures. */
function stamp(
  strip: Picture, frame: number, picture: Picture, from: Point, to: Point, scale: number, degrees: number, mirror = false,
): void {
  const turn = (degrees * Math.PI) / 180;
  const [cos, sin] = [Math.cos(turn) / scale, Math.sin(turn) / scale];
  const STEPS = 6;
  const drawn: { x: number; y: number; colour: Rgb }[] = [];
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const votes = new Map<string, number>();
      let hits = 0;
      for (let i = 0; i < STEPS * STEPS; i++) {
        const dx = x + ((i % STEPS) + 0.5) / STEPS - to[0] - 0.5;
        const dy = y + (Math.floor(i / STEPS) + 0.5) / STEPS - to[1] - 0.5;
        const across = dx * cos - dy * sin;
        const colour = picture.get(from[0] + 0.5 + (mirror ? -across : across), from[1] + 0.5 + dx * sin + dy * cos);
        if (!colour) continue;
        hits++;
        votes.set(colour.join(), (votes.get(colour.join()) ?? 0) + 1);
      }
      if (hits < STEPS * STEPS * 0.4) continue;
      const [winner] = [...votes].sort((a, b) => b[1] - a[1])[0];
      drawn.push({ x, y, colour: winner.split(',').map(Number) as Rgb });
    }
  }
  const solid = new Set(drawn.map(({ x, y }) => `${x},${y}`));
  for (const { x, y } of drawn) {
    for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
      if (!solid.has(`${nx},${ny}`) && nx >= 0 && nx < WIDTH) strip.set(frame * WIDTH + nx, ny, BLACK);
    }
  }
  for (const { x, y, colour } of drawn) strip.set(frame * WIDTH + x, y, colour);
}

function drawWeapon(strip: Picture, picture: Picture, { hold, grip, tip, reach, mirror }: Weapon): void {
  const [dx, dy] = [(tip[0] - grip[0]) * (mirror ? -1 : 1), tip[1] - grip[1]];
  const drawnAt = (Math.atan2(-dy, dx) * 180) / Math.PI;
  for (const [frame, pose] of FRAMES.entries()) {
    stamp(strip, frame, picture, grip, HAND[pose], reach / Math.hypot(dx, dy), HOLDS[hold][pose] - drawnAt, mirror);
  }
}

function drawBelt(strip: Picture, { main, trim }: Colours<Rgb>): void {
  const pick = (from: Rgb[], share: number) => from[Math.floor(share * (from.length - 1))];
  for (const [frame, pose] of FRAMES.entries()) {
    const { left, right, top, buckle } = BELT[pose === 'strike' ? 'strike' : 'stand'];
    for (let x = left; x <= right; x++) {
      const isBuckle = x >= buckle[0] && x <= buckle[1];
      const isEdge = x === buckle[0] - 1 || x === buckle[1] + 1;
      [0.75, 0.55, 0.3].forEach((share, row) => strip.set(
        frame * WIDTH + x, top + row, isEdge ? BLACK : pick(isBuckle ? trim : main, isBuckle ? share + 0.2 : share),
      ));
      strip.set(frame * WIDTH + x, top - 1, BLACK);
      strip.set(frame * WIDTH + x, top + 3, BLACK);
    }
  }
}

function drawCirclet(strip: Picture, { trim }: Colours<Rgb>): void {
  for (const [frame, pose] of FRAMES.entries()) {
    const { from, to } = CIRCLET[pose === 'strike' ? 'strike' : 'stand'];
    for (let x = from[0]; x <= to[0]; x++) {
      const y = Math.round(from[1] + ((to[1] - from[1]) * (x - from[0])) / (to[0] - from[0]));
      strip.set(frame * WIDTH + x, y, trim[Math.floor(trim.length * (x % 3 === 0 ? 0.9 : 0.5))]);
      strip.set(frame * WIDTH + x, y + 1, BLACK);
    }
  }
}

/** What all four outfits cover, in linen. It closes the gaps between pieces of different cuts. */
async function drawBody(strip: Picture): Promise<void> {
  const drawn = await outfits;
  for (const [frame, pose] of FRAMES.entries()) {
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        const colours = Object.values(COLUMN).map((column) => drawn.get(column * WIDTH + x, ROW[pose] * HEIGHT + y));
        if (colours.every((colour) => colour !== null)) strip.set(frame * WIDTH + x, y, colours[COLUMN.linen]!);
      }
    }
  }
}

async function save(strip: Picture, name: string): Promise<void> {
  const file = path.join(PUBLIC, heroGearSrc(name));
  await mkdir(path.dirname(file), { recursive: true });
  await sharp(strip.data, { raw: { width: strip.width, height: strip.height, channels: 4 } })
    .webp({ lossless: true, effort: 6 })
    .toFile(file);
}

async function main(): Promise<void> {
  const body = newStrip();
  await drawBody(body);
  await save(body, 'body');
  for (const slot of Object.keys(SLOT_CODE) as Slot[]) {
    const strip = newStrip();
    await drawPiece(strip, 'linen', slot);
    await save(strip, `linen ${slot}`);
  }

  for (const { name, slot, itemType, weightClass } of getAllItemTemplates()) {
    if (!slot || !DRAWN_SLOTS.has(slot)) continue;
    const strip = newStrip();
    const pictureOf = (item: string) => Picture.read(path.join(PUBLIC, itemImageSrc(item, itemType)), 2);
    const picture = await pictureOf(name);
    if (slot === 'main_hand') {
      if (!WEAPONS[name]) throw new Error(`${name} has no entry in WEAPONS`);
      drawWeapon(strip, picture, WEAPONS[name]);
    } else if (slot === 'off_hand') {
      if (!SHIELDS[name]) throw new Error(`${name} has no entry in SHIELDS`);
      FRAMES.forEach((pose, frame) => stamp(strip, frame, picture, [31.5, 31.5], SHIELD_AT[pose], SHIELDS[name], 0));
    } else if (slot === 'belt') {
      drawBelt(strip, coloursOf(name, picture));
    } else if (CROWNS.has(name)) {
      await drawPiece(strip, 'linen', 'head');
      FRAMES.forEach((pose, frame) => {
        const { at, turn } = CROWN[pose === 'strike' ? 'strike' : 'stand'];
        stamp(strip, frame, picture, [31.5, 31.5], at as Point, CROWN.scale, turn);
      });
    } else if (CIRCLETS.has(name)) {
      await drawPiece(strip, 'linen', 'head');
      drawCirclet(strip, coloursOf(name, picture));
    } else {
      // Trousers of cloth and leather are cut like the linen ones, only plate has knees and shins.
      const cut = CUT[name] ?? CUT_OF_WEIGHT[weightClass ?? 'medium'];
      const like = COLOURED_LIKE[name] ?? name;
      await drawPiece(strip, slot === 'legs' && cut !== 'plate' ? 'linen' : cut, slot as Slot, coloursOf(like, await pictureOf(like)));
    }
    await save(strip, name);
  }

  for (const [name, { file, ...weapon }] of Object.entries(COMPANION_WEAPONS)) {
    const strip = newStrip();
    drawWeapon(strip, await Picture.read(path.join(__dirname, file)), weapon);
    await save(strip, name);
  }
}

void main();
