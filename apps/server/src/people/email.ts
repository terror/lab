import * as Sentry from '@sentry/bun';
import { html } from 'hono/html';

import { env } from '../env';

const RESEND_URL = 'https://api.resend.com/emails';

const TIMEOUT_MS = 10_000;

export function emailReady() {
  return env.RESEND_API_KEY !== undefined && env.LAB_EMAIL_FROM !== undefined;
}

export async function inviteEmail(inviter: string, email: string) {
  const subject = `${inviter} invited you to Lab`;

  const about =
    'Lab is a shared AI workspace where you get your own private chats and memory.';

  const how = `Sign in with Google as ${email}.`;

  const ignore = 'If you weren’t expecting this, you can ignore it.';

  const page = await html`<!doctype html>
    <html lang="en">
      <body
        style="margin:0;padding:40px 24px;background:#ffffff;color:#171717;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6"
      >
        <div style="max-width:440px;margin:0 auto">
          <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3">
            ${subject}
          </h1>
          <p style="margin:0 0 24px">${about}</p>
          <a
            href="${env.LAB_ORIGIN}"
            style="display:inline-block;padding:10px 18px;border-radius:10px;background:#171717;color:#ffffff;font-weight:500;text-decoration:none"
            >Join Lab</a
          >
          <p style="margin:24px 0 0;color:#737373;font-size:13px">
            ${how}<br />${ignore}
          </p>
        </div>
      </body>
    </html>`;

  return {
    from: `Lab <${env.LAB_EMAIL_FROM}>`,
    html: page.toString(),
    subject,
    text: [subject, about, how, env.LAB_ORIGIN, ignore].join('\n\n'),
    to: email,
  };
}

export async function sendInvite(inviter: string, email: string) {
  if (!emailReady()) {
    return false;
  }

  try {
    const response = await fetch(RESEND_URL, {
      body: JSON.stringify(await inviteEmail(inviter, email)),
      headers: {
        authorization: `Bearer ${env.RESEND_API_KEY}`,
        'content-type': 'application/json',
      },
      method: 'POST',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new Error(`Resend failed (${response.status})`);
    }

    return true;
  } catch (error) {
    console.error(error);
    Sentry.captureException(error);

    return false;
  }
}
