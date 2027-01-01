import type { Metadata } from 'next';
import { WikiSection } from '@/components/wiki/WikiSection';
import { FormulaBlock } from '@/components/wiki/FormulaBlock';
import { AIM_LABELS, REACTION_CONDITIONS } from '@/components/screens/templateConditions';
import { COMBAT_ACTION_CONSTANTS, PREMIUM_CONSTANTS } from '@pocketrealm/shared';

const { Const } = FormulaBlock;

export const metadata: Metadata = {
  title: 'Combat Templates - Pocketrealm Wiki',
  description:
    'How combat templates play your moves: slots, conditions, reactions to announced attacks, and the choice of a target.',
};

const combatRelated = [
  { label: 'Combat Actions', href: '/wiki/combat/actions' },
  { label: 'Defensive Mechanics', href: '/wiki/combat/defensive-mechanics' },
  { label: 'Buffs & Debuffs', href: '/wiki/combat/buffs-debuffs' },
  { label: 'Encounter Sites', href: '/wiki/exploration/encounter-sites' },
];

/** What a reaction can ask that a slot can't. */
const ABOUT_ENEMIES: Record<string, string> = {
  physical_announced:
    'An enemy has announced a physical attack that will hit you for at least this share of your max HP. Several announced attacks count together.',
  magic_announced: 'The same for magic attacks.',
  enemies_at_least: 'At least this many enemies are alive.',
  target_hp_below: 'The enemy that this reaction would hit has less than this share of its HP left.',
};

export default function CombatTemplatesPage() {
  return (
    <WikiSection
      title="Combat Templates"
      summary="A combat template is your plan for a fight. It plays your moves wherever you don't pick them yourself: in ambushes, in camps with Auto-Resolve, in the Arena, in sparring and training, and in guild expeditions and world boss fights."
      related={combatRelated}
    >
      <h2>Slots</h2>
      <p>
        A template has one or more slots with one action each. The first round
        plays slot 1, the second round slot 2, and after the last slot it starts
        again. If you can&apos;t pay for the action of a slot, you Defend in that
        round. Without a template, you use a Light Attack in every round.
      </p>

      <h2>Conditions</h2>
      <p>
        A slot can have a condition and then two actions: <strong>Then</strong>{' '}
        if the condition is met, <strong>Else</strong> if it isn&apos;t. Slots ask
        about you: whether your HP, stamina or mana is below or above a share of
        the maximum, whether you have a certain buff or debuff, and whether there
        is any debuff to cleanse or any magical damage over time.
      </p>

      <h2>Reactions</h2>
      <p>
        A template can have up to <Const>{COMBAT_ACTION_CONSTANTS.MAX_REACTIONS}</Const>{' '}
        reactions. They are checked every round before the slots, from top to
        bottom. The first one that applies and that you can pay for replaces the
        slot of that round. Reactions can ask everything that slots can, and also
        about your enemies:
      </p>
      <table className="wiki-table">
        <thead>
          <tr>
            <th>Condition</th>
            <th>Met if</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(ABOUT_ENEMIES).map(([key, meaning]) => (
            <tr key={key}>
              <td>{REACTION_CONDITIONS[key].label}</td>
              <td>{meaning}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Monsters announce their strong attacks one round ahead, see{' '}
        <a href="/wiki/combat/defensive-mechanics">Defensive Mechanics</a>.
        Players announce nothing, so these two conditions are never met in the
        Arena.
      </p>

      <h2>Targets</h2>
      <p>An attack on a single enemy can choose whom it hits:</p>
      <ul>
        <li>
          <strong>{AIM_LABELS.weakest}</strong>: what happens if you choose nothing.
        </li>
        <li>
          <strong>{AIM_LABELS.strongest}</strong>: the enemy with the highest
          maximum damage.
        </li>
        <li>
          <strong>{AIM_LABELS.announcing}</strong>: the last chance to kill it
          before it strikes. If nobody announced anything, it is the one with the
          least HP again.
        </li>
      </ul>

      <h2>Three Reactions to Start With</h2>
      <ul>
        <li>
          Counter, if a physical attack is announced that costs{' '}
          <Const>{REACTION_CONDITIONS.physical_announced.threshold?.start}%</Const>{' '}
          of your max HP or more.
        </li>
        <li>Ward for magic attacks in the same way, if you have the mana.</li>
        <li>An attack that hits everyone, if three or more enemies are alive.</li>
      </ul>
      <p>
        Counter and Ward cost you a turn of attacking. Against small hits that is
        a bad trade, against big ones a very good one: the monster does no damage
        and also loses its next move.
      </p>

      <h2>How Many You Can Save</h2>
      <p>
        Free adventurers can save <Const>{PREMIUM_CONSTANTS.TEMPLATE_LIMIT_FREE}</Const>{' '}
        templates, Champion supporters{' '}
        <Const>{PREMIUM_CONSTANTS.TEMPLATE_LIMIT_CHAMPION}</Const>. You can switch
        to another one at any time, also between the rooms of a camp.
      </p>
    </WikiSection>
  );
}
