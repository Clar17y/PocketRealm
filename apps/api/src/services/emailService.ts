import { AUTH_CONSTANTS } from '@pocketrealm/shared';
import { Resend } from 'resend';
import { renderEmail, type EmailContent } from '../utils/emailLayout';

const resend = new Resend(process.env.RESEND_API_KEY);
const FROM_ADDRESS = process.env.EMAIL_FROM ?? 'noreply@pocketrealm.gg';
/** With a name in front, the inbox shows "PocketRealm" instead of "noreply". */
const SENDER = FROM_ADDRESS.includes('<') ? FROM_ADDRESS : `PocketRealm <${FROM_ADDRESS}>`;
const APP_URL = process.env.APP_URL ?? 'http://localhost:3002';

async function sendEmail(to: string, subject: string, content: EmailContent): Promise<void> {
  const { error } = await resend.emails.send({ from: SENDER, to, subject, ...renderEmail(content, APP_URL) });
  // Resend reports a refused email as a value. Without this nobody would hear of it.
  if (error) throw new Error(`Resend refused the email: ${error.message}`);
}

function linkLifetime(hours: number): string {
  return `This link works for ${hours} ${hours === 1 ? 'hour' : 'hours'}.`;
}

/** `offersTrial`: the Champion trial is granted once per account, so a changed address doesn't earn it again. */
export async function sendVerificationEmail(
  email: string,
  token: string,
  username: string,
  offersTrial: boolean,
): Promise<void> {
  const reward = `${AUTH_CONSTANTS.CHAMPION_TRIAL_DAYS} days of Champion`;

  await sendEmail(email, 'Confirm your email for PocketRealm', {
    preview: offersTrial ? `One click, and ${reward} are yours.` : 'One click, and your new address is confirmed.',
    header: { file: 'confirm.jpg', title: 'PocketRealm: Confirm your email' },
    greeting: offersTrial ? `Welcome, ${username}!` : `Hello, ${username}!`,
    text: 'Confirm your address, so you can get back into your account if you ever forget your password.',
    ...(offersTrial && {
      highlight: {
        title: `Your reward: ${reward}`,
        text: 'Champions gain turns faster, can save more of them, carry more in their backpack, and get more from crafting, gathering and bosses.',
      },
    }),
    button: { label: 'Confirm my email', url: `${APP_URL}/verify-email?token=${token}` },
    note: linkLifetime(AUTH_CONSTANTS.VERIFICATION_TOKEN_TTL_HOURS),
    footer: "You get this email because somebody used this address for a PocketRealm account. If it wasn't you, you can ignore it.",
  });
}

export async function sendPasswordResetEmail(
  email: string,
  token: string,
  username: string,
): Promise<void> {
  await sendEmail(email, 'Reset your PocketRealm password', {
    preview: 'Choose a new password for your account.',
    header: { file: 'password.jpg', title: 'PocketRealm: Reset your password' },
    greeting: `Hello, ${username}!`,
    text: 'Somebody asked for a new password for your account. If it was you, choose a new one here.',
    button: { label: 'Choose a new password', url: `${APP_URL}/reset-password?token=${token}` },
    note: linkLifetime(AUTH_CONSTANTS.RESET_TOKEN_TTL_HOURS),
    footer: "If it wasn't you, you can ignore this email. Your password stays as it is.",
  });
}
