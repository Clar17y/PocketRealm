import type { SkillXpGrantResponse } from '@/lib/api/combat';
import { titleCaseFromSnake } from '@/lib/format';

interface XpGrantListProps {
  grants: Pick<SkillXpGrantResponse, 'skillType' | 'xpAfterEfficiency' | 'leveledUp' | 'newLevel'>[];
}

/** What each skill has learned in a fight. */
export function XpGrantList({ grants }: XpGrantListProps) {
  if (grants.length === 0) return null;
  return (
    <div className="mt-1 space-y-0.5">
      {grants.map(({ skillType, xpAfterEfficiency, leveledUp, newLevel }) => (
        <div key={skillType} className="text-xs text-[var(--rpg-text-primary)]">
          +{xpAfterEfficiency} {titleCaseFromSnake(skillType)} XP
          {leveledUp && <span className="ml-1 text-[var(--rpg-gold)]">Level {newLevel}!</span>}
        </div>
      ))}
    </div>
  );
}
