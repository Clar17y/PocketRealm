// Tutorial step constants — shared between web and API.
// Step numbers define the tutorial progression order.
// All servers know three of them: claiming the starter weapon leads to COMBAT, at EXPLORE the exploration is a guided
// one, and nobody meets a road scene before DONE. Those numbers can't change without the other servers. The rest only
// matters to the website.

export const TUTORIAL_STEP_WELCOME = 0;
export const TUTORIAL_STEP_STARTER_WEAPON = 1;
export const TUTORIAL_STEP_COMBAT = 2;
export const TUTORIAL_STEP_EQUIP = 3;
export const TUTORIAL_STEP_SKILL_POINTS = 4;
export const TUTORIAL_STEP_SAVE_TEMPLATE = 5;
export const TUTORIAL_STEP_EXPLORE = 6;
export const TUTORIAL_STEP_ATTRIBUTE_POINTS = 7;
export const TUTORIAL_STEP_GATHER = 8;
export const TUTORIAL_STEP_TRAVEL = 9;
export const TUTORIAL_STEP_REFINE = 10;
export const TUTORIAL_STEP_CRAFT = 11;
export const TUTORIAL_STEP_DONE = 12;
export const TUTORIAL_COMPLETED = 13;
export const TUTORIAL_SKIPPED = -1;
