import { useCallback, useEffect, useRef } from 'react';
import { trackEvent } from '@/lib/analytics';
import { activateTemplate, claimStarterWeapon, updateTutorialStep } from '@/lib/api';
import {
  TUTORIAL_COMPLETED,
  TUTORIAL_SKIPPED,
  TUTORIAL_STEP_COMBAT,
  TUTORIAL_STEP_CRAFT,
  TUTORIAL_STEP_GATHER,
  TUTORIAL_STEP_REFINE,
  TUTORIAL_STEP_SAVE_TEMPLATE,
} from '@/lib/tutorial';

interface UseTutorialProgressionOptions {
  tutorialStep: number;
  /** There is nothing (left) to do for this step, such as no points to spend. */
  isStepDone: boolean;
  setTutorialStep: (step: number) => void;
  setActiveGatheringSkill: (skill: 'mining' | 'foraging' | 'woodcutting') => void;
  setActiveCraftingSkill: (skill: 'refining' | 'tanning' | 'weaving' | 'weaponsmithing' | 'armorsmithing' | 'leatherworking' | 'tailoring' | 'alchemy' | 'jewelcrafting') => void;
  setStarterWeaponType: (weaponType: 'melee' | 'ranged' | 'magic' | null) => void;
  loadAll: () => Promise<void>;
  handleLoadTemplates: () => Promise<void>;
}

export function useTutorialProgression({
  tutorialStep,
  isStepDone,
  setTutorialStep,
  setActiveGatheringSkill,
  setActiveCraftingSkill,
  setStarterWeaponType,
  loadAll,
  handleLoadTemplates,
}: UseTutorialProgressionOptions) {
  const advancingFromRef = useRef<number | null>(null);

  const advanceTutorial = useCallback(async (fromStep: number) => {
    if (tutorialStep !== fromStep || advancingFromRef.current === fromStep) {
      return;
    }

    advancingFromRef.current = fromStep;
    const nextStep = fromStep + 1;
    const response = await updateTutorialStep(nextStep);
    advancingFromRef.current = null;
    if (response.data) {
      setTutorialStep(response.data.tutorialStep);
      if (response.data.tutorialStep === TUTORIAL_COMPLETED) {
        trackEvent('tutorial_complete');
      }
    }
  }, [setTutorialStep, tutorialStep]);

  const skipTutorial = useCallback(async () => {
    const response = await updateTutorialStep(TUTORIAL_SKIPPED);
    if (response.data) {
      setTutorialStep(response.data.tutorialStep);
    }
  }, [setTutorialStep]);

  const handleTemplateSaved = useCallback(async (templateId?: string) => {
    if (templateId) {
      await activateTemplate(templateId);
      await handleLoadTemplates();
    }
    if (tutorialStep === TUTORIAL_STEP_SAVE_TEMPLATE) {
      await advanceTutorial(TUTORIAL_STEP_SAVE_TEMPLATE);
    }
  }, [advanceTutorial, handleLoadTemplates, tutorialStep]);

  /** Returns what went wrong, or null. The answer of the server leads to the first fight. */
  const handleClaimStarterWeapon = useCallback(async (
    weaponType: 'melee' | 'ranged' | 'magic',
  ): Promise<string | null> => {
    const response = await claimStarterWeapon(weaponType);
    // Claimed already: the answer got lost the first time, so carry on.
    if (response.error && response.error.code !== 'ALREADY_CLAIMED') {
      return response.error.message;
    }

    setStarterWeaponType(weaponType);
    if (response.data?.tutorialStep === undefined) {
      for (let step = tutorialStep + 1; step <= TUTORIAL_STEP_COMBAT; step += 1) {
        await updateTutorialStep(step);
      }
    }
    await loadAll();
    return null;
  }, [loadAll, setStarterWeaponType, tutorialStep]);

  useEffect(() => {
    if (isStepDone) {
      void advanceTutorial(tutorialStep);
    }
  }, [advanceTutorial, isStepDone, tutorialStep]);

  useEffect(() => {
    if (tutorialStep === TUTORIAL_STEP_GATHER) {
      setActiveGatheringSkill('woodcutting');
    } else if (tutorialStep === TUTORIAL_STEP_REFINE) {
      setActiveCraftingSkill('refining');
    } else if (tutorialStep === TUTORIAL_STEP_CRAFT) {
      setActiveCraftingSkill('weaponsmithing');
    }
  }, [setActiveCraftingSkill, setActiveGatheringSkill, tutorialStep]);

  return {
    advanceTutorial,
    skipTutorial,
    handleTemplateSaved,
    handleClaimStarterWeapon,
  };
}
