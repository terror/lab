import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type {
  Conversation,
  ConversationId,
  EntryId,
} from '@earendil-works/pi-durable';
import type { ChatEvents } from '@lab/protocol/schemas';
import type { Context } from 'hono';

import { eventSender, liveStream, onAbort } from '../http/live-stream';
import { openStream, watching } from '../http/user-streams';
import { readPlan, watchPlan } from './plan';
import { subscribeStatus } from './status';
import { stripOps, stripView } from './strip';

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
