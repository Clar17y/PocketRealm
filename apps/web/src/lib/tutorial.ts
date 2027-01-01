import {
  TUTORIAL_STEP_WELCOME,
  TUTORIAL_STEP_STARTER_WEAPON,
  TUTORIAL_STEP_COMBAT,
  TUTORIAL_STEP_EQUIP,
  TUTORIAL_STEP_SKILL_POINTS,
  TUTORIAL_STEP_SAVE_TEMPLATE,
  TUTORIAL_STEP_EXPLORE,
  TUTORIAL_STEP_ATTRIBUTE_POINTS,
  TUTORIAL_STEP_GATHER,
  TUTORIAL_STEP_TRAVEL,
  TUTORIAL_STEP_REFINE,
  TUTORIAL_STEP_CRAFT,
  TUTORIAL_STEP_DONE,
  TUTORIAL_COMPLETED,
  TUTORIAL_SKIPPED,
} from '@pocketrealm/shared';

export {
  TUTORIAL_STEP_WELCOME,
  TUTORIAL_STEP_STARTER_WEAPON,
  TUTORIAL_STEP_COMBAT,
  TUTORIAL_STEP_EQUIP,
  TUTORIAL_STEP_SKILL_POINTS,
  TUTORIAL_STEP_SAVE_TEMPLATE,
  TUTORIAL_STEP_EXPLORE,
  TUTORIAL_STEP_ATTRIBUTE_POINTS,
  TUTORIAL_STEP_GATHER,
  TUTORIAL_STEP_TRAVEL,
  TUTORIAL_STEP_REFINE,
  TUTORIAL_STEP_CRAFT,
  TUTORIAL_STEP_DONE,
  TUTORIAL_COMPLETED,
  TUTORIAL_SKIPPED,
};

export type BottomTab = 'home' | 'explore' | 'inventory' | 'combat' | 'profile';

export interface TutorialStepDef {
  banner: string;
  dialog: { title: string; body: string } | null;
  pulseTab: BottomTab | null;
  navigateTo: string | null;
}

/** The popup with the weapons covers the screen in both of the first two steps. */
const CHOOSE_WEAPON: TutorialStepDef = {
  banner: 'Kessa Ironweld has a weapon for you. Choose wisely!',
  dialog: null,
  pulseTab: null,
  navigateTo: null,
};

export const TUTORIAL_STEPS: Record<number, TutorialStepDef> = {
  [TUTORIAL_STEP_WELCOME]: CHOOSE_WEAPON,
  [TUTORIAL_STEP_STARTER_WEAPON]: CHOOSE_WEAPON,
  [TUTORIAL_STEP_COMBAT]: {
    banner: 'Vermin are nesting right in front of you, and your plan is ready. Fight!',
    dialog: null,
    pulseTab: 'combat',
    navigateTo: 'combat',
  },
  [TUTORIAL_STEP_EQUIP]: {
    banner: 'Kessa packed some headgear for you, too. Select it in your bag and equip it!',
    dialog: {
      title: 'Equipment',
      body: 'Loot from your fights goes into your bag, and Kessa has put some headgear in there, too. Select it and equip it. Armour softens the blows you take, and better weapons hit harder.',
    },
    pulseTab: 'inventory',
    navigateTo: 'inventory',
  },
  [TUTORIAL_STEP_SKILL_POINTS]: {
    banner: 'You have skill points! Learn a talent that unlocks a new action.',
    dialog: {
      title: 'Talents',
      body: 'You start with 5 skill points, and every skill level earns you another one. Spend them on a talent that unlocks a new action. You will use it in a moment.',
    },
    pulseTab: 'combat',
    navigateTo: 'talentTree',
  },
  [TUTORIAL_STEP_SAVE_TEMPLATE]: {
    banner: 'Edit your combat template, add your new action and save it!',
    dialog: {
      title: 'Combat Templates',
      body: 'Your character fights by a template: one action per round, then from the top again. Strong actions cost more stamina or mana, and without enough of it you only defend. Edit the template from your first fight, add your new action and save it.',
    },
    pulseTab: 'combat',
    navigateTo: 'templates',
  },
  [TUTORIAL_STEP_EXPLORE]: {
    banner: 'Invest 100 turns and explore your zone.',
    dialog: {
      title: 'Exploration',
      body: 'Everything in this world costs turns. You earn 1 turn per second and can bank 64,800 of them (18 hours\u2019 worth). Exploring uncovers encounter sites, resource nodes and hidden treasure, and the more turns you invest, the more you find. Try it with 100.',
    },
    pulseTab: 'explore',
    navigateTo: 'explore',
  },
  [TUTORIAL_STEP_ATTRIBUTE_POINTS]: {
    banner: 'You have attribute points! Allocate them to shape your build.',
    dialog: {
      title: 'Attribute Points',
      body: 'You have attribute points to allocate. Invest in Strength for melee power, Dexterity for ranged accuracy, Intelligence for magic damage, or spread them around. Your choices shape your character\u2019s strengths!',
    },
    pulseTab: 'home',
    navigateTo: 'home',
  },
  [TUTORIAL_STEP_GATHER]: {
    banner: 'Select a resource node and invest turns to mine materials.',
    dialog: {
      title: 'Gathering',
      body: 'Resource nodes let you mine ore and other materials. These materials are used for crafting equipment. Select a node and invest turns to gather resources.',
    },
    pulseTab: 'explore',
    navigateTo: 'gathering',
  },
  [TUTORIAL_STEP_TRAVEL]: {
    banner: 'Open the World Map and travel to the nearest town.',
    dialog: {
      title: 'Zone Travel',
      body: 'Crafting can only be done in towns. Open the World Map to see connected zones and travel to Millbrook, the nearest town. Travelling costs turns based on distance.',
    },
    pulseTab: 'explore',
    navigateTo: 'zones',
  },
  [TUTORIAL_STEP_REFINE]: {
    banner: 'Raw logs can\u2019t be used directly. Refine them into planks first!',
    dialog: {
      title: 'Refining',
      body: 'Raw materials like logs and ore must be refined before they can be used in crafting. Select a refining recipe and process your Oak Logs into Planks.',
    },
    pulseTab: 'explore',
    navigateTo: 'crafting',
  },
  [TUTORIAL_STEP_CRAFT]: {
    banner: 'Now use your refined materials to craft some gear!',
    dialog: {
      title: 'Crafting',
      body: 'Use refined materials to craft equipment. Select a recipe you have materials for and craft it. Higher crafting skill levels unlock better recipes and increase your chance of a critical craft.',
    },
    pulseTab: 'explore',
    navigateTo: 'crafting',
  },
  [TUTORIAL_STEP_DONE]: {
    banner: 'Tutorial complete! You\u2019ve learned the core loop. Good luck out there!',
    dialog: {
      title: 'Tutorial Complete!',
      body: 'You now know the core gameplay loop: Fight \u2192 Equip \u2192 Build \u2192 Explore \u2192 Gather \u2192 Travel \u2192 Refine \u2192 Craft. Keep progressing your skills, discover new zones, and take on tougher challenges!',
    },
    pulseTab: null,
    navigateTo: null,
  },
};

export function isTutorialActive(step: number): boolean {
  return step >= 0 && step < TUTORIAL_COMPLETED;
}
