import type { GearRequirement } from '@/lib/gearRequirements';

export function GearRequirements({ requirements }: { requirements: GearRequirement[] }) {
  return (
    <>
      {requirements.map(({ text, isMet }) => (
        <div key={text} className={`text-xs ${isMet ? 'text-[var(--rpg-text-secondary)]' : 'text-[var(--rpg-red)]'}`}>
          {text}
        </div>
      ))}
    </>
  );
}
