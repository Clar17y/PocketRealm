'use client';

import { useState } from 'react';
import { STARTER_LOADOUT } from '@pocketrealm/shared';
import { BASE_ACTION_DEFINITIONS } from '@pocketrealm/shared/constants/combatActionDefinitions';
import { itemImageSrc } from '@/lib/assets';
import { ItemIcon } from './common/ItemIcon';
import { ModalOverlay } from './common/ModalOverlay';

type WeaponType = 'melee' | 'ranged' | 'magic';

interface StarterWeaponOption {
  type: WeaponType;
  name: string;
  description: string;
  stat: string;
}

const WEAPONS: StarterWeaponOption[] = [
  {
    type: 'melee',
    name: "Kessa's Training Sword",
    description: 'Close combat. Scales with Strength.',
    stat: '+4 Attack',
  },
  {
    type: 'ranged',
    name: "Kessa's Training Bow",
    description: 'Ranged combat. Scales with Dexterity.',
    stat: '+3 Ranged Power',
  },
  {
    type: 'magic',
    name: "Kessa's Training Staff",
    description: 'Arcane arts. Scales with Intelligence.',
    stat: '+5 Magic Power',
  },
];

const { plan } = STARTER_LOADOUT;
const PLAN_MOVES = plan.actionIds
  .map((id) => BASE_ACTION_DEFINITIONS[id].name.replace(' Attack', ''))
  .join(' \u2192 ');

interface Props {
  /** Resolves to what went wrong, or null. */
  onSelect: (weaponType: WeaponType) => Promise<string | null>;
}

export function StarterWeaponPopup({ onSelect }: Props) {
  const [selected, setSelected] = useState<WeaponType | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = async () => {
    if (!selected) return;
    setError(null);
    setConfirming(true);
    setError(await onSelect(selected));
    setConfirming(false);
  };

  return (
    <ModalOverlay opacity={70}>
      <div className="flex max-h-full w-full max-w-md flex-col rounded-xl border-2 border-[var(--rpg-gold)] bg-[var(--rpg-surface)] p-4 shadow-xl">
        {/* Only this part scrolls on a small screen, so the button is always in sight. */}
        <div className="overflow-y-auto">
          <h2 className="mb-1 text-center text-xl font-bold text-[var(--rpg-gold)]">
            Welcome to Pocketrealm
          </h2>
          <p className="text-center text-sm text-[var(--rpg-text-secondary)]">
            &ldquo;Heading past the gate bare-handed? Not on my watch. Pick one.&rdquo;
          </p>
          <p className="mb-3 text-center text-xs italic text-[var(--rpg-text-secondary)]">
            Kessa Ironweld, Blacksmith
          </p>

          <div className="flex flex-col gap-2">
            {WEAPONS.map((w) => (
              <button
                key={w.type}
                onClick={() => setSelected(w.type)}
                aria-pressed={selected === w.type}
                className={`flex items-center gap-3 rounded-lg border p-2.5 text-left transition-all ${
                  selected === w.type
                    ? 'border-[var(--rpg-gold)] bg-[var(--rpg-gold)]/10'
                    : 'border-[var(--rpg-border)] hover:border-[var(--rpg-gold)]/50'
                }`}
              >
                <ItemIcon imageSrc={itemImageSrc(w.name, 'weapon')} name="" size="xl" className="shrink-0" />
                <span className="flex flex-col">
                  <span className="font-semibold text-[var(--rpg-text-primary)]">{w.name}</span>
                  <span className="text-sm text-[var(--rpg-text-secondary)]">{w.description}</span>
                  <span className="text-sm font-medium text-[var(--rpg-green-light)]">{w.stat}</span>
                </span>
              </button>
            ))}
          </div>

          <div className="mt-3 rounded-lg bg-[var(--rpg-background)] p-2.5 text-sm text-[var(--rpg-text-secondary)]">
            <h3 className="font-semibold text-[var(--rpg-text-primary)]">Your plan: {plan.name}</h3>
            <p>{plan.purpose} {plan.tradeoff}</p>
            <p className="my-1 font-medium text-[var(--rpg-gold)]">{PLAN_MOVES}</p>
            <p>One move per round, then from the top. You can change it whenever you like.</p>
          </div>
        </div>

        {error && (
          <p role="alert" className="mt-3 text-center text-sm text-[var(--rpg-red)]">
            That didn&rsquo;t work: {error}. Please try again.
          </p>
        )}

        <button
          onClick={handleConfirm}
          disabled={!selected || confirming}
          className="mt-3 w-full rounded-lg bg-[var(--rpg-gold)] px-4 py-2 font-semibold text-black transition-all hover:brightness-110 disabled:opacity-50"
        >
          {confirming ? 'Getting ready...' : 'Take it and fight'}
        </button>
      </div>
    </ModalOverlay>
  );
}
