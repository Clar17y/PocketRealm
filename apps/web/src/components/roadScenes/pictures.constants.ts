/** Somebody or something drawn for the road scenes, by scripts/monster-art/scenes.py. */
interface ScenePicture {
  /** What the file shows, from left to right. */
  poses: readonly string[];
  /** The poses between which it changes when it moves. Without them it hops. */
  gait?: readonly string[];
}

const ONE = { poses: ['one'] } as const;

/** Every name is a file `scene_<name>.webp` in public/assets/scenes. */
export const SCENE_PICTURES: Readonly<Record<string, ScenePicture>> = {
  errand_boy: { poses: ['run1', 'run2', 'pant', 'purse'], gait: ['run1', 'run2'] },
  hurt_bandit: { poses: ['hurt', 'bandaged', 'limp', 'lean'], gait: ['limp'] },
  sage_woman: { poses: ['pick', 'point', 'walk', 'leaf'], gait: ['walk'] },
  sword_boy: { poses: ['proud', 'show', 'march', 'sulk'], gait: ['march'] },
  carter: { poses: ['walk', 'raise', 'hit', 'coins'], gait: ['walk'] },
  courier: { poses: ['greet', 'gallop1', 'gallop2', 'purse'], gait: ['gallop1', 'gallop2'] },
  horse: { poses: ['stand', 'look', 'gallop1', 'gallop2'], gait: ['gallop1', 'gallop2'] },
  ferryman: { poses: ['stand', 'row', 'ask', 'point'] },
  gravedigger: { poses: ['lean', 'raise', 'hit', 'scratch'] },
  cup_player: { poses: ['hands', 'grin', 'shock', 'purse'] },
  rowan: { poses: ['berries', 'write', 'explain', 'chew'] },
  singer: { poses: ['sing1', 'sing2', 'listen', 'call'] },
  fae_dealer: { poses: ['smile', 'gold', 'laugh', 'write'] },
  worn_golem: { poses: ['sit', 'finger', 'stand', 'angry'] },
  goblin_painter: { poses: ['paint', 'proud', 'shy', 'angry'] },
  goblin_clerk: { poses: ['nod', 'stamp', 'panic', 'club'] },
  miner: { poses: ['joy', 'gold'] },
  woodcutter: { poses: ['walk', 'purse'], gait: ['walk'] },
  merchant: { poses: ['hug', 'run'], gait: ['run'] },
  traveller: { poses: ['raise', 'hit'] },
  mother: { poses: ['arms', 'purse', 'hug'] },

  sheep: { poses: ['stand', 'look', 'walk', 'jump'], gait: ['walk', 'stand'] },
  piglet: { poses: ['sleep', 'awake', 'run1', 'run2'], gait: ['run1', 'run2'] },
  little_flame: { poses: ['shiver', 'sneeze', 'happy', 'bottle'] },
  seedling: { poses: ['sleepy', 'afraid', 'smile', 'out'] },

  cart: { poses: ['whole', 'ditch'] },
  boat: ONE,
  table: ONE,
  signpost: ONE,
  shrine: ONE,
  oak: ONE,
  kettle: { poses: ['full', 'empty'] },
  pot: ONE,
  spoon: ONE,
  fire: { poses: ['flame1', 'flame2', 'flame3', 'flame4'] },
  embers: ONE,
  blanket: ONE,
  berry_bush: ONE,
  crate: ONE,
  rockfall: { poses: ['shut', 'open'] },
  beam: ONE,
  frame: ONE,
  slab: ONE,
  pit: ONE,
  rope: ONE,
  grave: ONE,
  door: { poses: ['shut', 'open'] },
  cottage: ONE,
  serpent: { poses: ['open', 'shut'] },
  coffin: { poses: ['shut', 'fingers', 'open', 'nailed'] },
  cocoon: { poses: ['whole', 'face', 'torn'] },
  bridge: ONE,
  nest_rock: ONE,
  great_crystal: ONE,
  purse: ONE,
  sack: ONE,
  trap: { poses: ['open', 'shut'] },
  barrel: ONE,
  book: { poses: ['shut', 'open'] },
  lantern: { poses: ['lit', 'dark'] },
  egg: ONE,
  cup: ONE,
  box: { poses: ['shut', 'open'] },
  firewood: ONE,
  leaves: ONE,
  bottle: ONE,
  basket: ONE,
  painting: { poses: ['first', 'better'] },
  flowers: ONE,
  flower: ONE,
  soup: ONE,
  pickaxe: ONE,
  board: ONE,
  planks: ONE,
};

/** How the hero walks, armed and with empty hands. */
export const HERO_GAITS: Readonly<Record<string, readonly string[]>> = {
  stand: ['walk1', 'walk2', 'walk3', 'walk4'],
  free: ['carry1', 'carry2', 'carry3', 'carry4'],
};
