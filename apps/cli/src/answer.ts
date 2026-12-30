import { applyImmutable } from '@earendil-works/chord/delta';
import type { EntryRecord } from '@earendil-works/pi-durable';
import { chatActivity, inboxState, liveState } from '@lab/protocol/activity';
import { type ChatEvents, MESSAGE_KIND } from '@lab/protocol/schemas';
import { EventSourceParserStream } from 'eventsource-parser/stream';

import { chatAddress } from './lab';

type View = ChatEvents['value'];

type Content = string | readonly { text?: string; type: string }[];

function textOf(content: Content) {
  return typeof content === 'string'
    ? content
    : content.map(({ text, type }) => (type === 'text' ? text : '')).join('');
}

export function answerOf({ model }: Pick<EntryRecord, 'model'>) {
  return (model ?? [])
    .flatMap((message) =>
      message.role === 'assistant' ? [textOf(message.content)] : []
    )
    .join('')
    .trim();
}

async function* views(response: Response) {
  if (!response.ok || !response.body) {
    throw new Error('Couldn’t follow the chat');
  }

  const events = response.body
    .pipeThrough(new TextDecoderStream())
    .pipeThrough(new EventSourceParserStream());

  let view: View | undefined;

  for await (const { data, event } of events) {
    if (event === 'value') {
      view = JSON.parse(data) as View;
    } else if (event === 'ops' && view) {
      view = applyImmutable(view, JSON.parse(data) as ChatEvents['ops']);
    } else {
      continue;
    }

    yield view;
  }
}

function written(view: View, after: number) {
  const partial = liveState(view)?.generation?.message;

  return [
    ...view.entries.filter(({ id }) => id > after).map(answerOf),
    partial ? textOf(partial.content).trim() : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export async function* follow(id: number, response: Response, after: number) {
  let shown = '';

  for await (const view of views(response)) {
    const text = written(view, after);

    if (text.startsWith(shown)) {
      yield text.slice(shown.length);
    } else {
      yield `\n\n${text}`;
    }

    shown = text;

    const live = liveState(view);

    const activity = chatActivity(live, inboxState(view));

    const received = view.entries.some(
      (entry) => entry.id > after && entry.kind === MESSAGE_KIND
    );

    if (activity === 'asking') {
      throw new Error(
        `Lab has a question. Answer it at ${await chatAddress(id)}`
      );
    }

    if (activity === 'idle' && received) {
      const { detail, reason } = live?.runFailure ?? {};

      if (reason) {
        throw new Error(`Lab couldn’t finish the answer: ${detail ?? reason}`);
      }

      return;
    }
  }

  throw new Error(
    `Lost the connection. The answer is at ${await chatAddress(id)}`
  );
}
