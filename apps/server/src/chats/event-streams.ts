import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type {
  Conversation,
  ConversationId,
  EntryId,
} from '@earendil-works/pi-durable';
import type { ChatEvent } from '@lab/protocol/schemas';
import type { Context } from 'hono';

import { allowed, auth } from '../account/auth';
import { canOpen } from '../core/records';
import { liveStream, onAbort } from '../http/live-stream';
import { readPlan, watchPlan } from './plan';
import { subscribeStatus } from './status';
import { stripOps, stripView } from './strip';

const LIMIT = 20;

const open = new Map<string, Set<AbortController>>();

function openStream(userId: string) {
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

async function watching(headers: Headers, id: ConversationId) {
  const user = await streamUser(headers);

  return user !== undefined && (await canOpen(user.id, id));
}

export async function openingView(
  conversation: Conversation,
  hiddenBefore: Date | undefined
) {
  const watch = await conversation.watch(BACKGROUND_CONTEXT);

  const view = stripView(watch.value, hiddenBefore);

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
    hiddenBefore,
    plans,
    userId,
  }: {
    chatId: ConversationId;
    from?: EntryId;
    hiddenBefore: Date | undefined;
    plans: boolean;
    userId: string;
  }
) {
  return liveStream(
    c,
    openStream(userId),
    (headers) => watching(headers, chatId),
    async (stream, signal) => {
      const send = (event: ChatEvent, data: string) =>
        stream.writeSSE({ data, event });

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

      await send('value', JSON.stringify(stripView(watch.value, hiddenBefore)));

      watch.start(async (call) => {
        if (call.kind === 'value') {
          const replaced = call.ops.some(([kind]) => kind === 'r');

          if (replaced) {
            await send(
              'value',
              JSON.stringify(stripView(call.value, hiddenBefore))
            );
          } else {
            await send('ops', stripOps(call.ops, hiddenBefore));
          }

          void status.report(call.value);
        }
      });

      if (plan) {
        await send('plan', JSON.stringify(plan.value));

        plan.start(async (call) => {
          if (call.kind === 'value') {
            await send('plan', JSON.stringify(call.value));
          }
        });
      }

      await watch.closed;
    }
  );
}
