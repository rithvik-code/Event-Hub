import 'server-only';
import { headers } from 'next/headers';
import { Resend } from 'resend';
import { getEnv } from '@/lib/env';
import { log } from '@/lib/logger';
import { absoluteUrl } from '@/lib/utils';

type EmailInput = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

/** True when a Resend API key is present. Without it, dev logs instead of sending. */
export function isEmailConfigured(): boolean {
  return Boolean(getEnv().RESEND_API_KEY);
}

export async function sendEmail(input: EmailInput): Promise<boolean> {
  const env = getEnv();

  if (!env.RESEND_API_KEY) {
    if (env.NODE_ENV === 'production') {
      log('warn', 'email.not_configured', { subject: input.subject });
      return false;
    }
    // Development fallback: no provider is configured, so print the full
    // message (including one-time links) to the server console.
    log('info', 'email.dev_console', {
      to: input.to,
      subject: input.subject,
      text: input.text,
    });
    return true;
  }

  try {
    const resend = new Resend(env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: env.EMAIL_FROM,
      to: input.to,
      subject: input.subject,
      html: input.html,
      text: input.text,
    });
    if (error) {
      log('error', 'email.send_failed', { subject: input.subject, providerError: error.message });
      return false;
    }
    return true;
  } catch (error) {
    log('error', 'email.send_exception', { subject: input.subject, error });
    return false;
  }
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function layout(title: string, body: string) {
  return `<!doctype html>
<html>
  <body style="margin:0;background:#f6f4ef;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1c2422;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
      <tr><td align="center">
        <table role="presentation" width="100%" style="max-width:560px;background:#ffffff;border-radius:16px;padding:36px;border:1px solid #e7e3da;">
          <tr><td style="font-size:20px;font-weight:700;letter-spacing:-0.02em;padding-bottom:24px;">Local-Event Hub</td></tr>
          <tr><td style="font-size:24px;font-weight:700;letter-spacing:-0.02em;line-height:1.25;padding-bottom:12px;">${title}</td></tr>
          <tr><td style="font-size:15px;line-height:1.6;color:#4b5552;">${body}</td></tr>
          <tr><td style="padding-top:28px;border-top:1px solid #eeeae2;font-size:12px;color:#7a8481;">You are receiving this because you have a Local-Event Hub account. If this was not you, you can safely ignore it.</td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
}

export function verificationUrl(token: string, origin?: string) {
  const path = `/verify-email?token=${encodeURIComponent(token)}`;
  return origin ? new URL(path, origin).toString() : absoluteUrl(path);
}

export function passwordResetUrl(token: string, origin?: string) {
  const path = `/reset-password?token=${encodeURIComponent(token)}`;
  return origin ? new URL(path, origin).toString() : absoluteUrl(path);
}

/**
 * In development, build links from the incoming request so they work when the
 * app is opened from a phone over the LAN (http://192.168.x.x:3100) instead of
 * always pointing at localhost. Production always uses the configured URL.
 */
export async function requestOrigin(): Promise<string | undefined> {
  if (process.env.NODE_ENV === 'production') return undefined;
  try {
    const headerList = await headers();
    const host = headerList.get('x-forwarded-host') ?? headerList.get('host');
    if (!host) return undefined;
    const proto = headerList.get('x-forwarded-proto') ?? 'http';
    return `${proto}://${host}`;
  } catch {
    return undefined;
  }
}

export async function sendVerificationEmail(
  to: string,
  name: string | null,
  token: string,
  origin?: string,
) {
  const url = verificationUrl(token, origin);
  const greeting = name ? `Hi ${escapeHtml(name.split(' ')[0] ?? name)},` : 'Hi there,';
  return sendEmail({
    to,
    subject: 'Verify your email for Local-Event Hub',
    text: `${greeting}\n\nVerify your email to RSVP, set reminders, and manage your membership:\n${url}\n\nIf the link does not open (for example on a phone), paste this code on the verify page:\n${token}\n\nThis code expires in 24 hours and can be used once.`,
    html: layout(
      'Verify your email',
      `<p>${greeting}</p><p>Verify your email to RSVP, set reminders, and manage your membership.</p>
       <p style="padding:20px 0;"><a href="${url}" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:10px;">Verify email</a></p>
       <p style="font-size:13px;color:#7a8481;">Button not working? Paste this code on the verify page:</p>
       <p style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;word-break:break-all;background:#f6f4ef;border-radius:8px;padding:10px 12px;">${escapeHtml(token)}</p>
       <p style="font-size:13px;color:#7a8481;">This code expires in 24 hours and can be used once.</p>`,
    ),
  });
}

export async function sendPasswordResetEmail(
  to: string,
  name: string | null,
  token: string,
  origin?: string,
) {
  const url = passwordResetUrl(token, origin);
  const greeting = name ? `Hi ${escapeHtml(name.split(' ')[0] ?? name)},` : 'Hi there,';
  return sendEmail({
    to,
    subject: 'Reset your Local-Event Hub password',
    text: `${greeting}\n\nReset your password (valid for 60 minutes, single use):\n${url}\n\nIf the link does not open, paste this code on the reset page:\n${token}\n\nIf you did not request this, no action is needed.`,
    html: layout(
      'Reset your password',
      `<p>${greeting}</p><p>Use the button below to choose a new password. This link expires in 60 minutes and can be used once.</p>
       <p style="padding:20px 0;"><a href="${url}" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:10px;">Choose a new password</a></p>
       <p style="font-size:13px;color:#7a8481;">Button not working? Paste this code on the reset page:</p>
       <p style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;word-break:break-all;background:#f6f4ef;border-radius:8px;padding:10px 12px;">${escapeHtml(token)}</p>
       <p style="font-size:13px;color:#7a8481;">If you did not request this, no action is needed.</p>`,
    ),
  });
}

export async function sendReminderEmail(input: {
  to: string;
  name: string | null;
  eventTitle: string;
  eventUrl: string;
  startLabel: string;
  venue: string;
}) {
  const greeting = input.name ? `Hi ${escapeHtml(input.name.split(' ')[0] ?? input.name)},` : 'Hi there,';
  return sendEmail({
    to: input.to,
    subject: `Reminder: ${input.eventTitle}`,
    text: `${greeting}\n\n${input.eventTitle}\n${input.startLabel}\n${input.venue}\n\nDetails: ${input.eventUrl}`,
    html: layout(
      'Your event is coming up',
      `<p>${greeting}</p><p style="font-weight:600;color:#1c2422;">${escapeHtml(input.eventTitle)}</p>
       <p>${escapeHtml(input.startLabel)}<br/>${escapeHtml(input.venue)}</p>
       <p style="padding:20px 0;"><a href="${input.eventUrl}" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:10px;">View event</a></p>`,
    ),
  });
}
