import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Conversation, ConversationId } from '@earendil-works/pi-durable';
import { getBunServer } from '@hono/bun';
import { PlanDoc } from '@lab/harness';
import type { Context } from 'hono';
import { streamSSE } from 'hono/streaming';

import { allowed, auth } from '../account/auth';
import { harness } from '../core/harness';
import { canOpen } from '../core/records';
import { stripOps, stripView } from './images';
import { subscribeStatus } from './status';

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

type BunServer = {
  timeout(request: Request, seconds: number): void;
};

async function watching(headers: Headers, id: ConversationId) {
  const session = await auth.api.getSession({
    headers,
    query: { disableRefresh: true },
  });

  return (
    session !== null &&
    (await allowed(session.user)) &&
    (await canOpen(session.user.id, id))
  );
}

async function watchPlan(conversation: Conversation) {
  await conversation.commit(async (tx) => {
    await tx.doc(PlanDoc, conversation.id);
  }, BACKGROUND_CONTEXT);

  return harness().watchDoc(PlanDoc, conversation.id, BACKGROUND_CONTEXT);
}

export async function openingView(conversation: Conversation) {
  const watch = await conversation.watch(BACKGROUND_CONTEXT);

  const view = stripView(watch.value);

  await watch.stop();

  const plan = await harness().snapshot(
    PlanDoc,
    conversation.id,
    BACKGROUND_CONTEXT
  );

  return { plan, view };
}

export function streamEvents(
  c: Context,
  conversation: Conversation,
  {
    chatId,
    plans,
    userId,
  }: { chatId: ConversationId; plans: boolean; userId: string }
) {
  getBunServer<BunServer>(c)?.timeout(c.req.raw, 0);

  return streamSSE(c, async (stream) => {
    const closed = openStream(userId);

    stream.onAbort(() => closed.abort());

    const watch = await conversation.watch(BACKGROUND_CONTEXT);

    const plan = plans ? await watchPlan(conversation) : undefined;

    const status = subscribeStatus(conversation.id, (value) =>
      stream.writeSSE({ event: 'status', data: value })
    );

    const stop = () => {
      status.unsubscribe();
      void watch.stop();
      void plan?.stop();
    };

    if (closed.signal.aborted) {
      stop();
      return;
    }

    closed.signal.addEventListener('abort', stop, { once: true });

    await stream.writeSSE({
      event: 'value',
      data: JSON.stringify(stripView(watch.value)),
    });

    watch.start(async (call) => {
      if (call.kind === 'value') {
        const replaced = call.ops.some(([kind]) => kind === 'r');

        await stream.writeSSE(
          replaced
            ? { event: 'value', data: JSON.stringify(stripView(call.value)) }
            : { event: 'ops', data: stripOps(call.ops) }
        );

        void status.report(call.value);
      }
    });

    if (plan) {
      await stream.writeSSE({
        event: 'plan',
        data: JSON.stringify(plan.value),
      });

      plan.start(async (call) => {
        if (call.kind === 'value') {
          await stream.writeSSE({
            event: 'plan',
            data: JSON.stringify(call.value),
          });
        }
      });
    }

    const beat = async () => {
      if (await watching(c.req.raw.headers, chatId).catch(() => false)) {
        await stream.write(': ping\n\n');
      } else {
        closed.abort();
      }
    };

    const heartbeat = setInterval(() => {
      void beat();
    }, 25_000);

    await watch.closed;

    clearInterval(heartbeat);
    closed.abort();
  });
}
