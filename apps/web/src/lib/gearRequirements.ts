import { getRequiredAttribute, type GameNumbers, type PlayerAttributes } from '@pocketrealm/shared';

export interface GearRequirement {
  text: string;
  isMet: boolean;
}

export interface GearWearer {
  characterLevel: number;
  attributes: PlayerAttributes;
  skills: Array<{ skillType: string; level: number }>;
}

/** What a piece of gear asks for before the player can put it on. The server checks the same. */
export function getGearRequirements(
  gear: Parameters<typeof getRequiredAttribute>[0],
  wearer: GearWearer,
  numbers: GameNumbers,
): GearRequirement[] {
  const requirements: GearRequirement[] = [];
  const level = gear.requiredLevel ?? 1;

  if (gear.itemType === 'armor') {
    requirements.push({ text: `Requires character level ${level}`, isMet: wearer.characterLevel >= level });
  } else if (gear.requiredSkill) {
    const skill = wearer.skills.find(({ skillType }) => skillType === gear.requiredSkill);
    requirements.push({ text: `Requires ${gear.requiredSkill} level ${level}`, isMet: (skill?.level ?? 1) >= level });
  }

  const required = getRequiredAttribute(gear, numbers);
  if (required) {
    requirements.push({
      text: `Requires ${required.points} ${required.attribute}`,
      isMet: wearer.attributes[required.attribute] >= required.points,
    });
  }

  return requirements;
}
