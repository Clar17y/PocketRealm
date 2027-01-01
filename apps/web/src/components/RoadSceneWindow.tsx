'use client';

import { useState, type ReactNode } from 'react';
import type { RoadSceneData, RoadSceneOption, RoadSceneResult } from '@pocketrealm/shared';
import { PixelButton } from '@/components/PixelButton';
import { ModalOverlay } from '@/components/common/ModalOverlay';
import { zoneImageSrc } from '@/lib/assets';
import { titleCaseFromSnake } from '@/lib/format';
import {
  describeCost,
  describeOutcome,
  describeResult,
  missingForOption,
  type RoadSceneWallet,
} from '@/lib/roadScenes';

interface SceneOptionProps {
  option: RoadSceneOption;
  zoneName: string;
  wallet: RoadSceneWallet;
  isBusy: boolean;
  onChoose: (option: RoadSceneOption) => void;
}

function SceneOption({ option, zoneName, wallet, isBusy, onChoose }: SceneOptionProps) {
  const cost = describeCost(option, wallet.guildTaxRate);
  const missing = missingForOption(option, wallet);
  const outcomes = option.outcomes
    .map((outcome) => ({ chance: outcome.chance, text: describeOutcome(outcome, zoneName).join(', ') || 'nothing happens' }))
    // "Nothing happens" would be wrong where somebody remembers it.
    .filter(({ chance, text }) => !(option.later && chance === 100 && text === 'nothing happens'));

  return (
    <button
      type="button"
      disabled={isBusy || missing !== null}
      onClick={() => onChoose(option)}
      className="w-full rounded-lg border border-[var(--rpg-border)] bg-[var(--rpg-background)] p-3 text-left transition-colors enabled:hover:border-[var(--rpg-gold)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--rpg-gold)] disabled:opacity-60"
    >
      <span className="block font-semibold text-[var(--rpg-text-primary)]">{option.label}</span>
      {cost && <span className="block text-xs text-[var(--rpg-gold)]">Costs {cost}</span>}
      {option.needs && (
        <span className="block text-xs text-[var(--rpg-gold)]">
          Needs {titleCaseFromSnake(option.needs.skill)} level {option.needs.level}
        </span>
      )}
      {missing && <span className="block text-xs text-[var(--rpg-red)]">You can&apos;t: {missing}</span>}
      {outcomes.map(({ chance, text }) => (
        <span key={`${chance}-${text}`} className="block text-xs text-[var(--rpg-text-secondary)] first-letter:uppercase">
          {option.outcomes.length > 1 ? `${chance}%: ${text}` : text}
        </span>
      ))}
      {option.later && (
        <span className="block text-xs italic text-[var(--rpg-blue-light)]">Somebody will remember this</span>
      )}
    </button>
  );
}

interface RoadSceneWindowProps {
  scene: RoadSceneData;
  /** Once the player has decided. */
  end: { option: RoadSceneOption; result: RoadSceneResult } | null;
  wallet: RoadSceneWallet;
  error: string | null;
  isBusy: boolean;
  onChoose: (option: RoadSceneOption) => void;
  onClose: () => void;
}

/** A short scene on the road that asks for a decision, and then how it ends. */
export function RoadSceneWindow({ scene, end, wallet, error, isBusy, onChoose, onClose }: RoadSceneWindowProps) {
  const [hasPicture, setHasPicture] = useState(true);
  const results = end ? describeResult(end.result, end.option, scene.zone.name) : [];

  let body: ReactNode;
  if (end) {
    body = (
      <>
        {results.length > 0 && (
          <ul className="space-y-1 text-sm text-[var(--rpg-gold)]">
            {results.map((result) => <li key={result} className="first-letter:uppercase">{result}</li>)}
          </ul>
        )}
        <PixelButton variant="gold" className="w-full" onClick={onClose}>Continue</PixelButton>
      </>
    );
  } else {
    body = (
      <>
        {error && <p className="text-sm text-[var(--rpg-red)]">{error}</p>}
        <div className="space-y-2">
          {scene.options.map((option) => (
            <SceneOption
              key={option.key}
              option={option}
              zoneName={scene.zone.name}
              wallet={wallet}
              isBusy={isBusy}
              onChoose={onChoose}
            />
          ))}
        </div>
        <button
          type="button"
          disabled={isBusy}
          onClick={onClose}
          className="w-full text-sm text-[var(--rpg-text-secondary)] underline hover:text-[var(--rpg-text-primary)]"
        >
          Decide later, before you leave this zone
        </button>
      </>
    );
  }

  return (
    <ModalOverlay onClose={isBusy ? undefined : onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={scene.title}
        className="max-h-[90vh] w-full max-w-md space-y-4 overflow-y-auto rounded-lg border border-[var(--rpg-gold)] bg-[var(--rpg-surface)] p-5 shadow-2xl"
      >
        {hasPicture && (
          <img
            src={zoneImageSrc(scene.zone.name)}
            alt=""
            className="h-32 w-full rounded-lg border border-[var(--rpg-border)] bg-[var(--rpg-background)] object-cover"
            onError={() => setHasPicture(false)}
          />
        )}
        <div className="text-center">
          <h2 className="font-almendra text-xl font-bold text-[var(--rpg-gold)]">{scene.title}</h2>
          <p className="text-xs text-[var(--rpg-text-secondary)]">{scene.zone.name}</p>
        </div>
        <p className="leading-relaxed text-[var(--rpg-text-primary)]">{end ? end.result.text : scene.text}</p>
        {body}
      </div>
    </ModalOverlay>
  );
}
