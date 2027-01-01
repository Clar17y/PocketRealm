import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { getSeen } from '@/lib/seen';
import { deleteCookie, writeCookie } from '@/lib/sharedCookie';
import { FeatureTutorial } from './FeatureTutorial';
import { OnboardingUiProvider } from './OnboardingUiContext';

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  window.history.replaceState(null, '', '/game');
  localStorage.clear();
  deleteCookie('pocketrealm_seen');
});

describe('FeatureTutorial', () => {
  it('does not show or mark storage when feature tutorials are disabled', async () => {
    render(
      <OnboardingUiProvider featureTutorialsEnabled={false}>
        <FeatureTutorial storageKey="forgeTutorialSeen" title="Disabled Tutorial">
          <p>Suppressed content</p>
        </FeatureTutorial>
      </OnboardingUiProvider>,
    );

    await waitFor(() => {
      expect(screen.queryByText('Disabled Tutorial')).toBeNull();
    });
    expect(getSeen('forgeTutorialSeen')).toBeNull();
  });

  it('shows when enabled and stores dismissal', async () => {
    render(
      <OnboardingUiProvider featureTutorialsEnabled>
        <FeatureTutorial storageKey="forgeTutorialSeen" title="Enabled Tutorial">
          <p>Visible content</p>
        </FeatureTutorial>
      </OnboardingUiProvider>,
    );

    expect(await screen.findByText('Enabled Tutorial')).toBeTruthy();
    expect(screen.getByText('Visible content')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Got it' }));

    await waitFor(() => {
      expect(screen.queryByText('Enabled Tutorial')).toBeNull();
    });
    expect(getSeen('forgeTutorialSeen')).toBe('1');
  });

  it('does not show what another website has shown', () => {
    writeCookie('pocketrealm_seen', 'forgeTutorialSeen=1');

    render(
      <OnboardingUiProvider featureTutorialsEnabled>
        <FeatureTutorial storageKey="forgeTutorialSeen" title="Known Tutorial">
          <p>Known content</p>
        </FeatureTutorial>
      </OnboardingUiProvider>,
    );

    expect(screen.queryByText('Known Tutorial')).toBeNull();
  });

  it('hides immediately without marking storage when feature tutorials become disabled', async () => {
    const { rerender } = render(
      <OnboardingUiProvider featureTutorialsEnabled>
        <FeatureTutorial storageKey="forgeTutorialSeen" title="Rerender Tutorial">
          <p>Visible before disabling</p>
        </FeatureTutorial>
      </OnboardingUiProvider>,
    );

    expect(await screen.findByText('Rerender Tutorial')).toBeTruthy();

    rerender(
      <OnboardingUiProvider featureTutorialsEnabled={false}>
        <FeatureTutorial storageKey="forgeTutorialSeen" title="Rerender Tutorial" condition={false}>
          <p>Visible before disabling</p>
        </FeatureTutorial>
      </OnboardingUiProvider>,
    );

    expect(screen.queryByText('Rerender Tutorial')).toBeNull();
    expect(getSeen('forgeTutorialSeen')).toBeNull();
  });

  it('hides immediately without marking storage when the condition becomes false', async () => {
    const { rerender } = render(
      <FeatureTutorial storageKey="forgeTutorialSeen" title="Conditional Tutorial">
        <p>Visible before condition changes</p>
      </FeatureTutorial>,
    );

    expect(await screen.findByText('Conditional Tutorial')).toBeTruthy();

    rerender(
      <FeatureTutorial storageKey="forgeTutorialSeen" title="Conditional Tutorial" condition={false}>
        <p>Visible before condition changes</p>
      </FeatureTutorial>,
    );

    expect(screen.queryByText('Conditional Tutorial')).toBeNull();
    expect(getSeen('forgeTutorialSeen')).toBeNull();
  });
});
