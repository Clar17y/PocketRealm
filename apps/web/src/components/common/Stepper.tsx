import { Minus, Plus } from 'lucide-react';

interface StepperProps {
  /** What is counted, in lower case, such as "quantity" */
  label: string;
  value: number;
  max: number;
  onChange: (value: number) => void;
}

const stepClass = 'w-8 h-8 rounded-lg bg-[var(--rpg-background)] flex items-center justify-center text-[var(--rpg-text-primary)] disabled:opacity-30 hover:bg-[var(--rpg-border)] transition-colors';

/** A number from 1 to `max` between a minus and a plus */
export function Stepper({ label, value, max, onChange }: StepperProps) {
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={() => onChange(Math.max(1, value - 1))}
        disabled={value <= 1}
        aria-label={`Decrease ${label}`}
        className={stepClass}
      >
        <Minus size={14} />
      </button>
      <span className="text-[12px] font-pixel text-[var(--rpg-gold)] w-10 text-center">{value}</span>
      <button
        type="button"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        aria-label={`Increase ${label}`}
        className={stepClass}
      >
        <Plus size={14} />
      </button>
    </div>
  );
}
