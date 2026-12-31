import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { templates } from '@lab/harness';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import {
  artifactChat,
  call,
  entries,
  settle,
  toolOutputs,
} from '../../test/client';
import { prompts, script, toolCall } from '../../test/models';
import { db } from '../core/db';
import { conversationOwner } from '../core/records';
import { env } from '../env';
import { changeValue } from './state';

test('artifact state is saved for its owner and read by the agent', async () => {
  const headers = await signIn();

  const id = await artifactChat(headers);

  const state = `/conversations/${id}/artifacts/bar/state`;

  await call(headers, 'PUT', `${state}?key=foo`, { value: '{"done":true}' });
  await call(headers, 'PUT', `${state}?key=bar`, { value: '1' });
  await call(headers, 'PUT', `${state}?key=bar`, { value: '2' });
  await call(headers, 'PUT', `${state}?key=baz`, { value: '3' });
  await call(headers, 'DELETE', `${state}?key=baz`);

  script(
    toolCall('artifact_state_read', { id: 'bar' }),
    toolCall('artifact_state_read', { id: 'qux' }),
    fauxAssistantMessage('done')
  );

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'foo',
  });

  await settle(id);

  expect({
    agent: (await toolOutputs(headers, id)).slice(1),
    deleted: await call(headers, 'GET', `${state}?key=baz`),
    missing: await call(
      headers,
      'GET',
      `/conversations/${id}/artifacts/qux/state?key=foo`
    ),
    other: await call(await signIn(), 'GET', `${state}?key=bar`),
    prompt: prompts.at(-1)?.artifact_apps,
    saved: await call(headers, 'GET', `${state}?key=bar`),
  }).toEqual({
    agent: [
      '"Baz" (bar) saved:\n\nbar: 2\nfoo: {"done":true}',
      'No artifact has the id "qux".',
    ],
    deleted: { body: { value: null }, status: 200 },
    missing: { body: { error: 'App not found' }, status: 404 },
    other: { body: { error: 'Conversation not found' }, status: 404 },
    prompt: `<artifact_apps>\n${templates.artifactApps}\n</artifact_apps>`,
    saved: { body: { value: '2' }, status: 200 },
  });
});

function change(args: object) {
  return toolCall('artifact_state_update', { id: 'bar', key: 'foo', ...args });
}

test('Lab changes what an artifact saved', async () => {
  const headers = await signIn();

  const id = await artifactChat(headers);

  const state = `/conversations/${id}/artifacts/bar/state?key=foo`;

  await call(headers, 'PUT', state, { value: '["foo"]' });

  const edits = [{ new: '"foo","bar"', old: '"foo"' }];

  script(
    change({ edits }),
    change({ edits: [{ new: '', old: ']' }] }),
    change({ edits: [{ new: '', old: 'baz' }] }),
    change({ edits, key: 'qux' }),
    change({ key: 'qux', value: '1' }),
    change({ value: 'x' }),
    change({ edits, value: '1' }),
    change({ edits, id: 'qux' }),
    fauxAssistantMessage('done')
  );

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'foo',
  });

  await settle(id);

  expect({
    agent: (await toolOutputs(headers, id)).slice(1),
    saved: (await call(headers, 'GET', state)).body,
  }).toEqual({
    agent: [
      'Changed "foo" in "Baz" (bar).',
      'The new value is not valid JSON.',
      'Edit 1 must match exactly once, but its old text matches 0 times.',
      '"Baz" has nothing saved under "qux".',
      'Changed "qux" in "Baz" (bar).',
      'The new value is not valid JSON.',
      'Pass either edits or value, not both. To replace the whole value, call this again with value and leave edits out.',
      'No artifact has the id "qux".',
    ],
    saved: { value: '["foo","bar"]' },
  });
});

test('a change to artifact state starts again from what someone else just saved', async () => {
  const headers = await signIn();

  const id = await artifactChat(headers);

  const ownerId = (await conversationOwner(id)) ?? '';

  const people = { ownerId, userId: ownerId };

  const place = { artifactId: 'bar', conversationId: id };

  const changes = ['bar', 'baz', 'qux'].map((item) =>
    changeValue(people, place, 'foo', (value) => ({
      value: `${value ?? ''} ${item}`,
    }))
  );

  await Promise.all(changes);

  const { body } = await call(
    headers,
    'GET',
    `/conversations/${id}/artifacts/bar/state?key=foo`
  );

  expect(body.value.split(' ').toSorted()).toEqual(['', 'bar', 'baz', 'qux']);
});

test('artifact state stops at its key, length, and storage limits', async () => {
  const headers = await signIn();

  const id = await artifactChat(headers);

  const state = `/conversations/${id}/artifacts/bar/state`;

  const ownerId = (await conversationOwner(id)) ?? '';

  await db.insert(schema.artifactState).values(
    Array.from({ length: 100 }, (_, index) => ({
      artifactId: 'bar',
      conversationId: id,
      key: String(index),
      ownerId,
      value: '',
    }))
  );

  const save = (key: string, value: string) =>
    call(headers, 'PUT', `${state}?key=${key}`, { value });

  env.LAB_STORAGE_LIMIT = 0.000_5;

  expect({
    full: await save('foo', ''),
    grown: await save('0', 'x'.repeat(1_000)),
    long: await save('0', 'x'.repeat(100_001)),
    replaced: await save('0', 'foo'),
  }).toEqual({
    full: {
      body: { error: 'An app can save up to 100 keys.' },
      status: 400,
    },
    grown: {
      body: {
        error:
          'You’ve used your 0.0005 MB of storage. Delete chats with files and empty the Trash to free up space.',
      },
      status: 413,
    },
    long: {
      body: {
        error: 'Too big: expected string to have <=100000 characters',
      },
      status: 400,
    },
    replaced: { body: null, status: 204 },
  });
});

test('concurrent saves cannot go over the key limit together', async () => {
  const headers = await signIn();

  const id = await artifactChat(headers);

  const ownerId = (await conversationOwner(id)) ?? '';

  await db.insert(schema.artifactState).values(
    Array.from({ length: 99 }, (_, index) => ({
      artifactId: 'bar',
      conversationId: id,
      key: String(index),
      ownerId,
      value: '',
    }))
  );

  const statuses = await Promise.all(
    Array.from(
      { length: 5 },
      async (_, index) =>
        (
          await call(
            headers,
            'PUT',
            `/conversations/${id}/artifacts/bar/state?key=foo${index}`,
            { value: '' }
          )
        ).status
    )
  );

  expect({
    keys: await db.$count(
      schema.artifactState,
      eq(schema.artifactState.conversationId, id)
    ),
    statuses: statuses.toSorted((a, b) => a - b),
  }).toEqual({ keys: 100, statuses: [204, 400, 400, 400, 400] });
});

test('a retried reply keeps the data its artifacts saved', async () => {
  const headers = await signIn();

  const id = await artifactChat(headers);

  await call(
    headers,
    'PUT',
    `/conversations/${id}/artifacts/bar/state?key=foo`,
    {
      value: 'x'.repeat(300),
    }
  );

  const reply = (await entries(headers, id))
    .filter(({ model }) => model?.[0]?.role === 'assistant')
    .at(-1);

  const retry = async () => {
    const { body: branch, status } = await call(
      headers,
      'POST',
      `/conversations/${id}/branches`,
      { entryId: reply?.id, kind: 'retry' }
    );

    if (status !== 201) {
      return { body: branch, status };
    }

    await settle(branch.id);

    return call(
      headers,
      'GET',
      `/conversations/${branch.id}/artifacts/bar/state?key=foo`
    );
  };

  script(fauxAssistantMessage('bar'));

  const kept = await retry();

  env.LAB_STORAGE_LIMIT = 0.000_9;

  expect({ full: await retry(), kept }).toEqual({
    full: {
      body: {
        error:
          'You’ve used your 0.0009 MB of storage. Delete chats with files and empty the Trash to free up space.',
      },
      status: 413,
    },
    kept: { body: { value: 'x'.repeat(300) }, status: 200 },
  });
});

test('names, keys and values with null characters are refused', async () => {
  const headers = await signIn();

  const app = `/conversations/${await artifactChat(headers)}/artifacts/bar`;

  const nul = '%00';

  expect([
    await call(headers, 'GET', `${app}/sources/foo${nul}`),
    await call(headers, 'DELETE', `${app}/sources/foo${nul}`),
    await call(headers, 'GET', `${app}/state?key=foo${nul}`),
    await call(headers, 'PUT', `${app}/state?key=foo`, { value: 'bar\0' }),
    await call(headers, 'PATCH', `${app}/state?key=foo`, {
      base: null,
      value: 'bar\0',
    }),
  ]).toEqual(
    Array.from({ length: 5 }, () => ({
      body: { error: 'Text can’t have null characters' },
      status: 400,
    }))
  );
});
