import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type {
  Conversation,
  ConversationView,
  EntryRecord,
} from '@earendil-works/pi-durable';
import { chatActivity, inboxState, liveState } from '@lab/protocol/activity';
import { MESSAGE_KIND } from '@lab/protocol/schemas';
import type { Context } from 'hono';

import { eventSender, liveStream, onAbort } from '../http/live-stream';
import { openStream, watching } from '../http/user-streams';
import { countViewer } from './event-streams';

type AnswerEvent =
  | { kind: 'asking' }
  | { kind: 'done' }
  | { kind: 'failed'; message: string }
  | { kind: 'text'; text: string };

type Content = string | readonly { text?: string; type: string }[];

function textOf(content: Content) {
  return typeof content === 'string'
    ? content
    : content.map(({ text, type }) => (type === 'text' ? text : '')).join('');
}

function answerOf({ model }: Pick<EntryRecord, 'model'>) {
  return (model ?? [])
    .flatMap((message) =>
      message.role === 'assistant' ? [textOf(message.content)] : []
    )
    .join('')
    .trim();
}

function written(view: ConversationView, after: number) {
  const partial = liveState(view)?.generation?.message;

  return [
    ...view.entries.filter(({ id }) => id > after).map(answerOf),
    partial ? textOf(partial.content).trim() : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

function ending(
  view: ConversationView,
  after: number
): AnswerEvent | undefined {
  const live = liveState(view);

  const activity = chatActivity(live, inboxState(view));

  if (activity === 'asking') {
    return { kind: 'asking' };
  }

  const received = view.entries.some(
    ({ id, kind }) => id > after && kind === MESSAGE_KIND
  );

  if (activity !== 'idle' || !received) {
    return undefined;
  }

  const { detail, reason } = live?.runFailure ?? {};

  return reason
    ? { kind: 'failed', message: detail ?? reason }
    : { kind: 'done' };
}

export function streamAnswer(
  c: Context,
  conversation: Conversation,
  { after, userId }: { after: number; userId: string }
) {
  const { id } = conversation;

  return liveStream(
    c,
    openStream(userId),
    (headers) => watching(headers, id),
    async (stream, signal) => {
      const send = eventSender<{ answer: AnswerEvent }>(stream);

      const watch = await conversation.watch(BACKGROUND_CONTEXT);

      onAbort(signal, () => void watch.stop());

      if (signal.aborted) {
        return;
      }

      countViewer(id, 1);

      onAbort(signal, () => countViewer(id, -1));

      let shown = '';

      let ended = false;

      const show = async (view: ConversationView) => {
        if (ended) {
          return;
        }

        const text = written(view, after);

        const last = ending(view, after);

        ended = last !== undefined;

        const added = text.startsWith(shown)
          ? text.slice(shown.length)
          : `\n\n${text}`;

        shown = text;

        if (added) {
          await send('answer', { kind: 'text', text: added });
        }

        if (last) {
          await send('answer', last);
          await watch.stop();
        }
      };

      await show(watch.value);

      if (!ended && !signal.aborted) {
        watch.start(async (call) => {
          if (call.kind === 'value') {
            await show(call.value);
          }
        });
      }

      await watch.closed;
    }
  );
}
