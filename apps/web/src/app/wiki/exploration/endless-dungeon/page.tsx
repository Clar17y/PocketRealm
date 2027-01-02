import type { Metadata } from 'next';
import { getDungeonDrops, getDungeonStrengthPercent } from '@pocketrealm/game-engine';
import { DUNGEON_BONUSES, DUNGEON_CONSTANTS, ENCOUNTER_SITE_CONSTANTS } from '@pocketrealm/shared';
import { WikiSection } from '@/components/wiki/WikiSection';

const {
  DEFEAT_LOOT_LOSS_PERCENT, ELITE_FLOOR_INTERVAL, LOOT, MINI_BOSS_FLOOR_INTERVAL, MOBS_PER_FLOOR, REPEATED_BONUS_SHARE, REST,
} = DUNGEON_CONSTANTS;
const SHOWN_FLOORS = [1, 5, 10, 15, 20, 30];
const KINDS = { might: 'Might', guard: 'Guard', fortune: 'Fortune' };

export const metadata: Metadata = {
  title: 'Endless Dungeon - Pocketrealm Wiki',
  description: 'The weekly dungeon without a last floor: how its monsters grow, the bonuses between floors, its loot and its ranking.',
};

export default function EndlessDungeonPage() {
  return (
    <WikiSection
      title="Endless Dungeon"
      summary="A dungeon without a last floor. Everybody meets the same monsters until Monday, when a new one opens. After each floor you take one of three bonuses and go deeper, or you leave with your loot."
      related={[
        { label: 'Encounter Sites', href: '/wiki/exploration/encounter-sites' },
        { label: 'Elites & Mini-Bosses', href: '/wiki/exploration/mob-roles' },
        { label: 'Actions & Abilities', href: '/wiki/combat/actions' },
      ]}
    >
      <h2>A Run</h2>
      <ul>
        <li>You come in rested, and what happens to your health in the dungeon stays there. Turns, potions and the wear on your gear are real.</li>
        <li>A floor costs the turns of an ordinary fight for each of its monsters.</li>
        <li>
          After each floor you get back <strong>{REST.hp}%</strong> of your HP and <strong>{REST.stamina}%</strong> of your stamina
          and mana.
        </li>
        <li>A run waits for you as long as you like. You can have one at a time, and as many in a week as you want.</li>
      </ul>

      <h2>The Floors</h2>
      <p>
        {MOBS_PER_FLOOR.min} to {MOBS_PER_FLOOR.max} monsters of one family wait on a floor. Every {ELITE_FLOOR_INTERVAL}th floor has
        an Elite, and every {MINI_BOSS_FLOOR_INTERVAL}th a Mini-Boss instead. All of them match the level that you had when you came
        in. What changes from floor to floor is their strength, and how often each of them drops something:
      </p>
      <table className="wiki-table">
        <thead>
          <tr>
            <th>Floor</th>
            <th>HP and damage</th>
            <th>Drops</th>
          </tr>
        </thead>
        <tbody>
          {SHOWN_FLOORS.map((floor) => (
            <tr key={floor}>
              <td>{floor}</td>
              <td>{getDungeonStrengthPercent(floor)}%</td>
              <td>{getDungeonDrops('trash', floor).toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        The monsters announce their strong attacks one round ahead, as in a camp.{' '}
        <a href="/wiki/combat/defensive-mechanics">Counter or Ward</a> stops them, and your{' '}
        <a href="/wiki/combat/templates">combat template</a> can do that by itself. Deep down this matters more than anything else.
      </p>

      <h2>Bonuses</h2>
      <p>
        After each floor you choose between one of each kind. What doesn&apos;t work at once lasts until the end of your run. Taken
        again, it adds only <strong>{REPEATED_BONUS_SHARE * 100}%</strong> of what it added the time before, so different bonuses
        bring you deeper.
      </p>
      <table className="wiki-table">
        <thead>
          <tr>
            <th>Kind</th>
            <th>Bonus</th>
            <th>Effect</th>
          </tr>
        </thead>
        <tbody>
          {Object.values(DUNGEON_BONUSES).map(({ kind, name, description }) => (
            <tr key={name}>
              <td>{KINDS[kind]}</td>
              <td>{name}</td>
              <td>{description}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Loot</h2>
      <ul>
        <li>
          Each monster that you beat drops what it also drops elsewhere. An Elite drops <strong>{LOOT.DROPS.elite}</strong> times
          and a Mini-Boss <strong>{LOOT.DROPS.mini_boss}</strong> times as much as the others.
        </li>
        <li>
          If your template wins a floor alone, the floor pays <strong>{ENCOUNTER_SITE_CONSTANTS.AUTO_RESOLVE_DROP_MULTIPLIER}</strong>{' '}
          times as much. One move or target of your own, or another template in the middle of the fight, and it pays the
          ordinary loot.
        </li>
        <li>
          Your loot is yours when you leave. A defeat, or running away from a fight, costs{' '}
          <strong>{DEFEAT_LOOT_LOSS_PERCENT}%</strong> of it and ends your run.
        </li>
      </ul>

      <h2>The Ranking</h2>
      <p>
        Your deepest cleared floor of the week counts. Of two players with the same floor, the one who was there first is ahead.
      </p>
    </WikiSection>
  );
}
