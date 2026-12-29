import { schema } from '@lab/db';
import { eq } from 'drizzle-orm';
import { createECDH, createHash } from 'node:crypto';
import { generateRequestDetails } from 'web-push';

import { db } from '../core/db';
import { env } from '../env';

const table = schema.pushSubscription;

const DAY_SECONDS = 24 * 60 * 60;

const TIMEOUT_MS = 10_000;

const gone = new Set([403, 404, 410]);

function serverKeys() {
  const secret = env.LAB_CREDENTIALS_KEY ?? env.BETTER_AUTH_SECRET;

  const pair = createECDH('prime256v1');

  pair.setPrivateKey(createHash('sha256').update(`${secret}:push`).digest());

  return {
    privateKey: pair.getPrivateKey('base64url'),
    publicKey: pair.getPublicKey('base64url'),
  };
}

const keys = serverKeys();

export const { publicKey } = keys;

export type Alert = {
  badge: number;
  body: string;
  id: number;
  title: string;
};

export async function sendPush(
  { auth, endpoint, p256dh }: typeof table.$inferSelect,
  { badge, body, id, title }: Alert
) {
  const request = generateRequestDetails(
    { endpoint, keys: { auth, p256dh } },
    JSON.stringify({ badge, body, id, title }),
    {
      TTL: DAY_SECONDS,
      urgency: 'high',
      vapidDetails: { ...keys, subject: env.LAB_ORIGIN },
    }
  );

  const response = await fetch(endpoint, {
    body: new Uint8Array(request.body),
    headers: request.headers,
    method: request.method,
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (gone.has(response.status)) {
    await db.delete(table).where(eq(table.endpoint, endpoint));

    return;
  }

  if (!response.ok) {
    throw new Error(`Push service answered ${response.status}`);
  }
}
