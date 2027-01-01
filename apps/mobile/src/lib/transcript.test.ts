import {
  CompactionEntry,
  type EntryRecord,
  type InboxState,
  type LiveState,
  type TranscriptItem,
} from '@earendil-works/pi-durable';
import { runEndingTitles } from '@lab/protocol/alerts';
import { CONTINUE_PROMPT, MESSAGE_KIND } from '@lab/protocol/schemas';
import { expect, test } from 'bun:test';

import { liveRows, savedRows } from './transcript';

type Part = { name?: string; text?: string; type: string };

const text = (words: string) => ({ text: words, type: 'text' });

const toolCall = { name: 'foo', type: 'toolCall' };

function entry(id: number, kind: string, data: unknown, model?: unknown) {
  return {
    entry: { data, id, kind, model: model ? [model] : [] },
    kind: 'entry',
  } as unknown as TranscriptItem & { entry: EntryRecord };
}

const asked = (id: number, words: string) =>
  entry(id, MESSAGE_KIND, { files: [], text: words }, { role: 'user' });

const answered = (id: number, ...content: Part[]) =>
  entry(id, 'pi.assistant', {}, { content, role: 'assistant' });

const result = (id: number, toolName: string, details: unknown) =>
  entry(
    id,
    'pi.toolResult',
    {},
    { content: [], details, role: 'toolResult', toolCallId: 'a', toolName }
  );

const live = (state: unknown) => state as LiveState;

const show = (items: TranscriptItem[], state?: LiveState, inbox?: InboxState) =>
  liveRows(savedRows(items), state, inbox, items);

test('tool calls in a row become one line', () => {
  const rows = show([
    asked(1, 'foo'),
    answered(2, text('bar'), toolCall, toolCall),
    entry(3, 'pi.toolResult', {}, { content: [], role: 'toolResult' }),
    answered(4, toolCall),
    answered(5, text('baz')),
  ]);

  expect(rows).toMatchObject([
    { kind: 'message', text: 'foo' },
    { kind: 'answer', text: 'bar' },
    { count: 3, kind: 'steps' },
    { kind: 'answer', text: 'baz' },
  ]);
});

test('images come with the message, or from its saved entry', () => {
  const image = { mimeType: 'image/webp', type: 'image' };

  expect(
    show([
      entry(
        1,
        'pi.user',
        {},
        {
          content: [
            { text: 'foo', type: 'text' },
            { ...image, data: 'bar' },
            { ...image, data: '' },
          ],
          role: 'user',
        }
      ),
    ])
  ).toMatchObject([
    {
      images: [
        { data: 'bar', mimeType: 'image/webp' },
        { entryId: 1, index: 1 },
      ],
      text: 'foo',
    },
  ]);
});

test('what you answered stays in the chat', () => {
  const approval = { action: 'foo', decision: 'approved', summary: [] };

  expect(
    show(
      [
        answered(1, { name: 'ask_user', type: 'toolCall' }),
        result(2, 'ask_user', { answer: 'baz', options: [], question: 'bar' }),
        result(3, 'location_ask', { answer: 'denied' }),
        result(4, 'forget', { approval }),
        result(5, 'forget', { approval: { ...approval, decision: 'denied' } }),
        result(6, 'forget', { approval: { ...approval, decision: undefined } }),
      ],
      live({ run: {} })
    )
  ).toMatchObject([
    { answer: 'baz', kind: 'receipt', prompt: 'bar' },
    { answer: 'Not shared', kind: 'receipt', prompt: 'Location' },
    { answer: 'Approved', kind: 'receipt', prompt: 'foo' },
    { answer: 'Denied', kind: 'receipt', prompt: 'foo' },
  ]);
});

test('an answer keeps its row when it is saved, and when earlier ones load', () => {
  const writing = live({ generation: { message: { content: [text('bar')] } } });

  const [, streaming] = show([asked(1, 'foo')], writing);
  const [, saved] = show([asked(1, 'foo'), answered(2, text('bar'))]);

  expect(streaming).toMatchObject({ streaming: true, text: 'bar' });
  expect(saved).toEqual({ ...streaming, streaming: false } as typeof saved);

  const later = [answered(8, text('foo')), answered(9, text('bar'))];

  expect(show([asked(1, 'foo'), ...later]).at(-1)?.key).toBe(
    show(later).at(-1)?.key
  );
});

test('only the last answer of a finished turn can be copied', () => {
  const items = [
    asked(1, 'foo'),
    answered(2, text('bar'), toolCall),
    answered(3, text('baz')),
    asked(4, 'bob'),
    answered(5, text('foo')),
  ];

  const done = (state?: LiveState) =>
    show(items, state).flatMap((row) =>
      row.kind === 'answer' ? [row.done] : []
    );

  expect(done()).toEqual([false, true, true]);
  expect(done(live({ run: {} }))).toEqual([false, true, false]);
});

test('an answer keeps its buttons when Lab summarizes right after it', () => {
  const rows = show([
    asked(1, 'foo'),
    answered(2, text('bar')),
    entry(3, CompactionEntry.kind, {}),
  ]);

  expect(rows).toMatchObject([
    { kind: 'message' },
    { done: true, kind: 'answer' },
    { kind: 'notice' },
  ]);
});

test('what Lab tells itself to continue stays out of the chat', () => {
  expect(
    show([
      entry(1, 'pi.user', undefined, {
        content: CONTINUE_PROMPT,
        role: 'user',
      }),
    ])
  ).toEqual([]);
});

test('an answer you stopped can’t be tried again', () => {
  expect(
    show([asked(1, 'foo')], live({ runFailure: { reason: 'aborted' } })).at(-1)
  ).toEqual({
    key: 'failure',
    kind: 'failure',
    retry: false,
    text: 'Stopped',
  });
});

test('waiting messages and a failed answer come last', () => {
  const inbox = {
    items: [{ content: [text('bar')], id: 7, mode: 'steer' }],
  } as unknown as InboxState;

  expect(
    show(
      [asked(1, 'foo')],
      live({ runFailure: { reason: 'model_error' } }),
      inbox
    )
  ).toMatchObject([
    { queued: false, text: 'foo' },
    { kind: 'failure', retry: true },
    { queued: true, text: 'bar' },
  ]);
});

const failures = (item: TranscriptItem, state?: LiveState) =>
  show([item], state).flatMap((row) =>
    row.kind === 'failure' && row.retry ? [row.text] : []
  );

test('an answer cut off by a limit says so once Lab has stopped', () => {
  const cut = entry(
    1,
    'pi.assistant',
    {},
    { content: [text('foo')], role: 'assistant', stopReason: 'length' }
  );

  const stopped = entry(
    1,
    'pi.toolResult',
    {},
    { content: [], role: 'toolResult', toolName: 'foo' }
  );

  expect([
    failures(cut),
    failures(stopped),
    failures(cut, live({ run: {} })),
  ]).toEqual([
    [runEndingTitles.length_limit],
    [runEndingTitles.spend_limit],
    [],
  ]);
});
