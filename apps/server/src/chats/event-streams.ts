import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type {
  Conversation,
  ConversationId,
  EntryId,
} from '@earendil-works/pi-durable';
import type { ChatEvents } from '@lab/protocol/schemas';
import type { Context } from 'hono';

import { allowed, auth } from '../account/auth';
import { canOpen } from '../core/records';
import { eventSender, liveStream, onAbort } from '../http/live-stream';
import { readPlan, watchPlan } from './plan';
import { subscribeStatus } from './status';
import { stripOps, stripView } from './strip';

const LIMIT = 20;

const open = new Map<string, Set<AbortController>>();

const viewers = new Map<ConversationId, number>();

export function isWatched(id: ConversationId) {
  return viewers.has(id);
}

export function countViewer(id: ConversationId, change: -1 | 1) {
  const count = (viewers.get(id) ?? 0) + change;

  if (count > 0) {
    viewers.set(id, count);
  } else {
    viewers.delete(id);
  }
}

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

export async function openingView(conversation: Conversation) {
  const watch = await conversation.watch(BACKGROUND_CONTEXT);

  const view = stripView(watch.value);

  await watch.stop();

  const plan = await readPlan(conversation.id);

  return { plan, view };
}

export function streamEvents(
  c: Context,
  conversation: Conversation,
  {
    chatId,
    from,
    plans,
    userId,
  }: {
    chatId: ConversationId;
    from?: EntryId;
    plans: boolean;
    userId: string;
  }
) {
  return liveStream(
    c,
    openStream(userId),
    (headers) => watching(headers, chatId),
    async (stream, signal) => {
      const send = eventSender<ChatEvents>(stream);

      const watch = await conversation.watch(BACKGROUND_CONTEXT, { from });

      onAbort(signal, () => void watch.stop());

      const plan = plans ? await watchPlan(conversation) : undefined;

      onAbort(signal, () => void plan?.stop());

      const status = subscribeStatus(conversation.id, (value) =>
        send('status', value)
      );

      onAbort(signal, status.unsubscribe);

      if (signal.aborted) {
        return;
      }

      countViewer(conversation.id, 1);

      onAbort(signal, () => countViewer(conversation.id, -1));

      await send('value', stripView(watch.value));

      watch.start(async (call) => {
        if (call.kind === 'value') {
          const replaced = call.ops.some(([kind]) => kind === 'r');

          if (replaced) {
            await send('value', stripView(call.value));
          } else {
            await send('ops', stripOps(call.ops));
          }

          void status.report(call.value);
        }
      });

      if (plan) {
        await send('plan', plan.value);

        plan.start(async (call) => {
          if (call.kind === 'value') {
            await send('plan', call.value);
          }
        });
      }

      await watch.closed;
    }
  );
}
