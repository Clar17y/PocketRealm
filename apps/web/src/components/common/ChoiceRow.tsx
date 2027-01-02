import { cn } from '@/lib/utils';

interface Choice<T> {
  value: T;
  label: string;
  /** A second line, such as a chance */
  detail?: string;
}

interface ChoiceRowProps<T> {
  label: string;
  choices: Array<Choice<T>>;
  value: T | undefined;
  onChange: (value: T) => void;
}

/** Buttons of the same size in one row. One of them is chosen. */
export function ChoiceRow<T extends string | number>({ label, choices, value, onChange }: ChoiceRowProps<T>) {
  return (
    <div role="group" aria-label={label} className="flex gap-2">
      {choices.map((choice) => {
        const isChosen = choice.value === value;
        return (
          <button
            key={choice.value}
            type="button"
            aria-pressed={isChosen}
            onClick={() => onChange(choice.value)}
            className={cn(
              'min-h-[36px] min-w-0 flex-1 rounded-lg border px-1 py-1 text-sm leading-tight transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--rpg-gold)]',
              isChosen
                ? 'border-[var(--rpg-gold)] bg-[var(--rpg-gold)]/15 text-[var(--rpg-text-primary)]'
                : 'border-[var(--rpg-border)] bg-[var(--rpg-background)] text-[var(--rpg-text-secondary)] hover:border-[var(--rpg-text-secondary)]',
            )}
          >
            {choice.label}{' '}
            {choice.detail && <span className="block text-xs text-[var(--rpg-gold)]">{choice.detail}</span>}
          </button>
        );
      })}
    </div>
  );
}
