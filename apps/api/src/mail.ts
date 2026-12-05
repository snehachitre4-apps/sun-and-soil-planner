import nodemailer from 'nodemailer';

export interface Email {
  to: string;
  subject: string;
  text: string;
  html: string;
}
export type SendEmail = (email: Email) => Promise<void>;

/**
 * Sends email over SMTP (any provider: Brevo's free plan, Gmail, a company server), so the provider
 * can change without code changes. Null when SMTP is not set, and the app then hides "Forgot password?".
 */
export function smtpMailer(env: NodeJS.ProcessEnv): SendEmail | null {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM } = env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS || !MAIL_FROM) return null;
  const port = Number(SMTP_PORT ?? 587);
  const transport = nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure: port === 465, // 465 is TLS from the start; 587 upgrades with STARTTLS
    requireTLS: port !== 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });
  return async (email) => {
    await transport.sendMail({ from: MAIL_FROM, ...email });
  };
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The password reset email, in the same plain words as the app. */
export function resetPasswordEmail(to: string, link: string): Email {
  return {
    to,
    subject: 'Reset your Sun & Soil password',
    text: `Someone asked to reset the password for your Sun & Soil Planner account.\n\nChoose a new password here (the link works for 1 hour):\n${link}\n\nIf this wasn't you, ignore this email. Your password stays the same.`,
    html: `<p>Someone asked to reset the password for your Sun &amp; Soil Planner account.</p>
<p><a href="${escape(link)}">Choose a new password</a> (the link works for 1 hour).</p>
<p>If this wasn't you, ignore this email. Your password stays the same.</p>`,
  };
}
