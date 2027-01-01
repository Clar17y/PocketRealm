import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  TUTORIAL_STEP_COMBAT,
  TUTORIAL_STEP_EQUIP,
  TUTORIAL_STEP_REFINE,
  TUTORIAL_STEP_SAVE_TEMPLATE,
  TUTORIAL_STEP_STARTER_WEAPON,
  TUTORIAL_STEP_WELCOME,
} from '@/lib/tutorial';
import { useTutorialProgression } from './useTutorialProgression';

const { activateTemplate, claimStarterWeapon, updateTutorialStep } = vi.hoisted(() => ({
  activateTemplate: vi.fn(),
  claimStarterWeapon: vi.fn(),
  updateTutorialStep: vi.fn(),
}));

vi.mock('@/lib/api', () => ({
  activateTemplate,
  claimStarterWeapon,
  updateTutorialStep,
}));

vi.mock('@/lib/analytics', () => ({
  trackEvent: vi.fn(),
}));

function renderProgression(tutorialStep: number, isStepDone = false) {
  const options = {
    tutorialStep,
    isStepDone,
    setTutorialStep: vi.fn(),
    setActiveGatheringSkill: vi.fn(),
    setActiveCraftingSkill: vi.fn(),
    setStarterWeaponType: vi.fn(),
    loadAll: vi.fn().mockResolvedValue(undefined),
    handleLoadTemplates: vi.fn().mockResolvedValue(undefined),
  };
  return { ...renderHook(() => useTutorialProgression(options)), ...options };
}

describe('useTutorialProgression', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    updateTutorialStep.mockImplementation(async (step: number) => ({ data: { tutorialStep: step } }));
  });

  it('sets the refining tab when the tutorial reaches the refine step', () => {
    const { setActiveCraftingSkill, setActiveGatheringSkill } = renderProgression(TUTORIAL_STEP_REFINE);

    expect(setActiveCraftingSkill).toHaveBeenCalledWith('refining');
    expect(setActiveGatheringSkill).not.toHaveBeenCalled();
  });

  it('activates and reloads a template, then advances the tutorial when saving during the tutorial step', async () => {
    activateTemplate.mockResolvedValue({ data: { success: true } });
    const { result, setTutorialStep, handleLoadTemplates } = renderProgression(TUTORIAL_STEP_SAVE_TEMPLATE);

    await act(async () => {
      await result.current.handleTemplateSaved('template-1');
    });

    expect(activateTemplate).toHaveBeenCalledWith('template-1');
    expect(handleLoadTemplates).toHaveBeenCalled();
    expect(updateTutorialStep).toHaveBeenCalledWith(TUTORIAL_STEP_SAVE_TEMPLATE + 1);
    expect(setTutorialStep).toHaveBeenCalledWith(TUTORIAL_STEP_SAVE_TEMPLATE + 1);
  });

  it('passes a step without anything to do once, however often it is asked to', async () => {
    const { result, setTutorialStep } = renderProgression(TUTORIAL_STEP_EQUIP, true);

    await act(() => result.current.advanceTutorial(TUTORIAL_STEP_EQUIP));
    await waitFor(() => expect(setTutorialStep).toHaveBeenCalledWith(TUTORIAL_STEP_EQUIP + 1));

    expect(updateTutorialStep).toHaveBeenCalledTimes(1);
  });

  describe('taking the first weapon', () => {
    it('leaves the steps to a server that leads to the first fight itself', async () => {
      claimStarterWeapon.mockResolvedValue({ data: { success: true, tutorialStep: TUTORIAL_STEP_COMBAT } });
      const { result, loadAll, setStarterWeaponType } = renderProgression(TUTORIAL_STEP_WELCOME);

      const error = await act(() => result.current.handleClaimStarterWeapon('magic'));

      expect(error).toBeNull();
      expect(setStarterWeaponType).toHaveBeenCalledWith('magic');
      expect(updateTutorialStep).not.toHaveBeenCalled();
      expect(loadAll).toHaveBeenCalled();
    });

    it.each([
      { title: 'with a server that does not know the first fight', answer: { data: { success: true } } },
      { title: 'if the answer of an earlier try got lost', answer: { error: { code: 'ALREADY_CLAIMED', message: 'Starter weapon already claimed' } } },
    ])('goes there step by step $title', async ({ answer }) => {
      claimStarterWeapon.mockResolvedValue(answer);
      const { result, loadAll } = renderProgression(TUTORIAL_STEP_WELCOME);

      const error = await act(() => result.current.handleClaimStarterWeapon('melee'));

      expect(error).toBeNull();
      expect(updateTutorialStep.mock.calls).toEqual([[TUTORIAL_STEP_STARTER_WEAPON], [TUTORIAL_STEP_COMBAT]]);
      expect(loadAll).toHaveBeenCalled();
    });

    it('tells what went wrong and changes nothing', async () => {
      claimStarterWeapon.mockResolvedValue({ error: { code: 'NETWORK_ERROR', message: 'Unable to reach the server' } });
      const { result, loadAll, setStarterWeaponType } = renderProgression(TUTORIAL_STEP_WELCOME);

      const error = await act(() => result.current.handleClaimStarterWeapon('melee'));

      expect(error).toBe('Unable to reach the server');
      expect(setStarterWeaponType).not.toHaveBeenCalled();
      expect(updateTutorialStep).not.toHaveBeenCalled();
      expect(loadAll).not.toHaveBeenCalled();
    });
  });
});
