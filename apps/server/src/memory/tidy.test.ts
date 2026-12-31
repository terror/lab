import { contentText, fauxAssistantMessage } from '@earendil-works/pi-ai';
import type { MemoryState } from '@lab/harness';
import { expect, setSystemTime, spyOn, test } from 'bun:test';

import { signIn } from '../../test/auth';
import { call, chat, saying } from '../../test/client';
import { models } from '../models/models';
import {
  changedAt,
  editMemory,
  removeMemory,
  tidyMemories,
  undoMerges,
} from './service';
import { parsePlan } from './tidy';

type Memory = MemoryState['memories'][number];

test('a run tidies memories once enough have changed', async () => {
  setSystemTime(new Date('2030-01-01T12:00:00Z'));

  const headers = await signIn();

  await call(headers, 'PUT', '/schedules/timezone', {
    timezone: 'Pacific/Kiritimati',
  });

  const texts = async () =>
    (await call(headers, 'GET', '/memory')).body.memories.map(
      ({ text }: { text: string }) => text
    );

  for (const text of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) {
    await call(headers, 'POST', '/memory', { text });
  }

  const { memories } = (await call(headers, 'GET', '/memory')).body;

  const helper = spyOn(models, 'completeSimple').mockImplementation(
    async (_model, { messages }) =>
      fauxAssistantMessage(
        contentText(messages[0]?.content ?? '', '').startsWith('Today is')
          ? JSON.stringify({
              merge: [{ ids: [memories[0].id, memories[1].id], text: 'foo' }],
              stale: [],
            })
          : 'foo'
      )
  );

  const run = () => chat(headers, { content: 'foo' });

  await run();
  await run();

  const requests = helper.mock.calls
    .map(([, { messages }]) => contentText(messages[0]?.content ?? '', ''))
    .filter((input) => input.startsWith('Today is'));

  helper.mockRestore();

  const { merges } = (await call(headers, 'GET', '/memory')).body;

  const tidied = await texts();

  const say = saying(headers);

  const shown = await say('memory_list', 'GET', '/memory');

  const said = await say('memory_undo_merged', 'POST', '/memory/merges/undo');

  const undone = await call(headers, 'GET', '/memory');

  expect({
    kept: await say('memory_keep_merged', 'DELETE', '/memory/merges'),
    merges,
    requests: requests.map((input) =>
      [...input.matchAll(/\d{4}-\d\d-\d\d/g)].flat()
    ),
    said,
    shown: shown.split('\n').find((line) => line.includes('→')),
    tidied,
    undone: [undone.body.merges, await texts()],
  }).toEqual({
    kept: '{"error":"Lab hasn’t merged any memories"}',
    merges: [{ from: ['a', 'b'], id: expect.any(String), text: 'foo' }],
    requests: [Array(9).fill('2030-01-02')],
    said: 'Brought back the memories from before Lab merged them',
    shown: 'a + b → foo',
    tidied: ['c', 'd', 'e', 'f', 'g', 'h', 'foo'],
    undone: [[], ['c', 'd', 'e', 'f', 'g', 'h', 'a', 'b']],
  });
});

test('tidying is tried again after the next run when the model fails', async () => {
  const headers = await signIn();

  for (const text of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) {
    await call(headers, 'POST', '/memory', { text });
  }

  const helper = spyOn(models, 'completeSimple').mockImplementation(
    async (_model, { messages }) =>
      contentText(messages[0]?.content ?? '', '').startsWith('Today is')
        ? fauxAssistantMessage('', { errorMessage: 'foo', stopReason: 'error' })
        : fauxAssistantMessage('foo')
  );

  await chat(headers, { content: 'foo' });
  await chat(headers, { content: 'foo' });

  const requests = helper.mock.calls.filter(([, { messages }]) =>
    contentText(messages[0]?.content ?? '', '').startsWith('Today is')
  );

  helper.mockRestore();

  expect(requests.length).toBe(4);
});

function tidy(memories: Memory[], ids: string[], stale: string[] = []) {
  const state: MemoryState = {
    instructions: '',
    memories: structuredClone(memories),
  };

  tidyMemories(state, {
    now: 9,
    plan: { merge: [{ ids, text: 'foo' }], stale },
    seen: new Map(memories.map((memory) => [memory.id, changedAt(memory)])),
  });

  return state;
}

const bar = { createdAt: 1, details: 'baz', id: 'bar', text: 'bar' };

const qux = { chatId: 7, createdAt: 2, id: 'qux', text: 'qux', updatedAt: 3 };

test('a merge keeps the details and the latest source of its memories', () => {
  expect(tidy([bar, qux], ['bar', 'qux'])).toEqual({
    instructions: '',
    memories: [
      {
        chatId: 7,
        createdAt: 1,
        details: 'baz',
        id: expect.any(String),
        text: 'foo',
        updatedAt: 3,
      },
    ],
    tidied: { at: 9, merges: [{ from: [bar, qux], id: expect.any(String) }] },
  });
});

function separate(memories: Memory[], ids: string[]) {
  expect(tidy(memories, ids)).toEqual({
    instructions: '',
    memories,
    tidied: { at: 9, merges: [] },
  });
}

test('memories that should stay apart are not merged', () => {
  separate([bar, qux], ['bar']);
  separate([bar, qux], ['bar', 'baz']);
  separate([bar, { ...qux, apart: true }], ['bar', 'qux']);
  separate([bar, { ...qux, projectId: 1 }], ['bar', 'qux']);
  separate([bar, { ...qux, details: 'a'.repeat(10_000) }], ['bar', 'qux']);
});

test('an edit clears the note that a memory may be out of date', () => {
  const state = tidy([bar], [], ['bar']);

  const flagged = state.memories.map(({ stale }) => stale);

  editMemory(state, { id: 'bar', now: 4 });

  expect([flagged, state.memories]).toEqual([
    [true],
    [{ ...bar, updatedAt: 4 }],
  ]);
});

test('undoing merges leaves a merged memory you edited alone', () => {
  const state = tidy([bar, qux], ['bar', 'qux']);

  const id = state.memories[0]?.id ?? '';

  editMemory(state, { id, now: 10 });

  const kept = state.tidied?.merges.length;

  editMemory(state, { id, now: 10, text: 'quux' });
  undoMerges(state, 11);

  expect({ kept, state }).toEqual({
    kept: 1,
    state: {
      instructions: '',
      memories: [
        {
          chatId: 7,
          createdAt: 1,
          details: 'baz',
          id,
          text: 'quux',
          updatedAt: 10,
        },
      ],
      tidied: { at: 11, merges: [] },
    },
  });
});

test('forgetting a merged memory forgets what it came from', () => {
  const state = tidy([bar, qux], ['bar', 'qux']);

  removeMemory(state, state.memories[0]?.id ?? '');

  expect(state).toEqual({
    instructions: '',
    memories: [],
    tidied: { at: 9, merges: [] },
  });
});

test('a plan is read from a reply', () => {
  const empty = { merge: [], stale: [] };

  expect([
    parsePlan('```json\n{"merge":[],"stale":["foo"]}\n```'),
    parsePlan('{"merge":"foo","stale":[]}'),
    parsePlan('foo'),
  ]).toEqual([{ merge: [], stale: ['foo'] }, empty, empty]);
});
