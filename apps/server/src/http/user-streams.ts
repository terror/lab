import type { ConversationId } from '@earendil-works/pi-durable';

import { allowed, auth } from '../account/auth';
import { canOpen } from '../core/records';

const LIMIT = 20;

const open = new Map<string, Set<AbortController>>();

export function openStream(userId: string) {
  const streams = open.get(userId) ?? new Set<AbortController>();

  const stream = new AbortController();

  open.set(userId, streams.add(stream));

  stream.signal.addEventListener(
    'abort',
    () => {
      streams.delete(stream);

      if (streams.size === 0) {
        open.delete(userId);
      }
    },
    { once: true }
  );

  for (const oldest of [...streams].slice(0, -LIMIT)) {
    oldest.abort();
  }

  return stream;
}

export function closeStreams(userId: string) {
  for (const stream of open.get(userId) ?? []) {
    stream.abort();
  }
}

export async function streamUser(headers: Headers) {
  const session = await auth.api.getSession({
    headers,
    query: { disableRefresh: true },
  });

  return session && (await allowed(session.user)) ? session.user : undefined;
}

export async function watching(
  headers: Headers,
  id: ConversationId,
  allows = canOpen
) {
  const user = await streamUser(headers);

  return user !== undefined && (await allows(user.id, id));
}
