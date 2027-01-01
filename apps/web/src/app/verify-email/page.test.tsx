import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resendVerification, verifyEmail } from '@/lib/api';
import { clearSession, readSession } from '@/lib/session';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams('token=expired'),
}));

vi.mock('next/image', () => ({
  default: ({ fill: _fill, priority: _priority, ...props }: React.ImgHTMLAttributes<HTMLImageElement> & { fill?: boolean; priority?: boolean }) =>
    React.createElement('img', props),
}));

vi.mock('@/lib/api', () => ({
  resendVerification: vi.fn(),
  verifyEmail: vi.fn(),
}));

import VerifyEmailPage from './page';

afterEach(() => {
  cleanup();
  clearSession();
  vi.clearAllMocks();
});

describe('VerifyEmailPage', () => {
  it('sends a new mail with a login from before the websites shared it', async () => {
    window.history.replaceState(null, '', '/verify-email');
    localStorage.setItem('accessToken', 'old-access');
    localStorage.setItem('refreshToken', 'old-refresh');
    vi.mocked(verifyEmail).mockResolvedValue({ error: { message: 'Link expired', code: 'INVALID_TOKEN' } });
    vi.mocked(resendVerification).mockResolvedValue({ data: { message: 'sent' } });

    render(<VerifyEmailPage />);
    fireEvent.click(await screen.findByText('Resend Verification Email'));

    expect(await screen.findByText('New verification email sent! Check your inbox.')).toBeTruthy();
    expect(readSession()).toEqual({ accessToken: 'old-access', refreshToken: 'old-refresh' });
  });
});
