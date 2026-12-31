import { existsSync } from 'fs';
import { resolve } from 'path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { send } = vi.hoisted(() => ({ send: vi.fn() }));

vi.mock('resend', () => ({
  Resend: vi.fn().mockImplementation(function (this: { emails: { send: typeof send } }) {
    this.emails = { send };
  }),
}));

import { sendVerificationEmail, sendPasswordResetEmail } from './emailService';

interface SentEmail {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
}

function sentEmail(): SentEmail {
  expect(send).toHaveBeenCalledTimes(1);
  return send.mock.calls[0][0] as SentEmail;
}

beforeEach(() => {
  send.mockReset().mockResolvedValue({ data: { id: 'email-1' }, error: null });
});

describe('sendVerificationEmail', () => {
  it('sends the verification link as HTML and as plain text, with a readable sender', async () => {
    await sendVerificationEmail('user@example.com', 'abc123token', 'TestUser', true);

    const email = sentEmail();
    expect(email.from).toBe('PocketRealm <noreply@pocketrealm.gg>');
    expect(email.to).toBe('user@example.com');
    expect(email.subject).toBe('Confirm your email for PocketRealm');
    expect(email.html).toContain('href="http://localhost:3002/verify-email?token=abc123token"');
    expect(email.text).toContain('Confirm my email:\nhttp://localhost:3002/verify-email?token=abc123token');
    expect(email.html).toContain('src="http://localhost:3002/email/confirm.jpg"');
    expect(email.html).toContain('Welcome, TestUser!');
    expect(email.text).toContain('This link works for 24 hours.');
  });

  it('promises the Champion trial only to an account that can still get it', async () => {
    await sendVerificationEmail('user@example.com', 'abc123token', 'TestUser', true);
    const first = sentEmail();
    expect(first.html).toContain('Your reward: 3 days of Champion');
    expect(first.text).toContain('Your reward: 3 days of Champion');

    send.mockClear();
    await sendVerificationEmail('user@example.com', 'abc123token', 'TestUser', false);
    const later = sentEmail();
    expect(later.html).not.toContain('Champion');
    expect(later.text).not.toContain('Champion');
  });

  it('fails when Resend refuses the email', async () => {
    send.mockResolvedValue({ data: null, error: { name: 'validation_error', message: 'Unknown sender' } });

    await expect(sendVerificationEmail('user@example.com', 'abc123token', 'TestUser', true))
      .rejects.toThrow('Resend refused the email: Unknown sender');
  });

  it('keeps a name that EMAIL_FROM already has', async () => {
    vi.stubEnv('EMAIL_FROM', 'The Realm <realm@example.com>');
    vi.resetModules();
    const { sendVerificationEmail: sendWithName } = await import('./emailService.js');
    vi.unstubAllEnvs();

    await sendWithName('user@example.com', 'abc123token', 'TestUser', true);

    expect(sentEmail().from).toBe('The Realm <realm@example.com>');
  });
});

describe('sendPasswordResetEmail', () => {
  it('sends the reset link as HTML and as plain text', async () => {
    await sendPasswordResetEmail('user@example.com', 'abc123token', 'TestUser');

    const email = sentEmail();
    expect(email.from).toBe('PocketRealm <noreply@pocketrealm.gg>');
    expect(email.to).toBe('user@example.com');
    expect(email.subject).toBe('Reset your PocketRealm password');
    expect(email.html).toContain('href="http://localhost:3002/reset-password?token=abc123token"');
    expect(email.text).toContain('Choose a new password:\nhttp://localhost:3002/reset-password?token=abc123token');
    expect(email.html).toContain('src="http://localhost:3002/email/password.jpg"');
    expect(email.html).toContain('Hello, TestUser!');
    expect(email.text).toContain('This link works for 1 hour.');
  });
});

describe('the pictures and fonts of the emails', () => {
  it('are files of the website', async () => {
    await sendVerificationEmail('user@example.com', 'abc123token', 'TestUser', true);
    await sendPasswordResetEmail('user@example.com', 'abc123token', 'TestUser');

    const html = send.mock.calls.map((call) => (call[0] as SentEmail).html).join('');
    const files = new Set([...html.matchAll(/localhost:3002\/email\/([\w.-]+)/g)].map((match) => match[1]));
    expect(files.size).toBe(4);
    for (const file of files) {
      expect(existsSync(resolve(process.cwd(), '../web/public/email', file)), file).toBe(true);
    }
  });
});
