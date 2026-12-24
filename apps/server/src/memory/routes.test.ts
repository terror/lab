import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { expect, test } from 'bun:test';

import { signIn } from '../../test/auth';
import { call, chat, create, toolDetails } from '../../test/client';
import { script, toolCall } from '../../test/models';
import { memory } from './tools';

test('memories and instructions can be managed', async () => {
  const headers = await signIn();

  await call(headers, 'PATCH', '/memory', { instructions: 'foo' });

  const added = await call(headers, 'POST', '/memory', { text: 'bar' });

  const [entry] = added.body.memories;

  expect([
    added.status,
    await call(headers, 'DELETE', `/memory/${entry.id}`),
    await call(headers, 'DELETE', `/memory/${entry.id}`),
  ]).toEqual([
    201,
    {
      body: { instructions: 'foo', memories: [], referenceChats: false },
      status: 200,
    },
    { body: { error: 'Memory not found' }, status: 404 },
  ]);

  await call(headers, 'PATCH', '/memory', { instructions: '' });
});

test('a memory can be edited', async () => {
  const headers = await signIn();

  const added = await call(headers, 'POST', '/memory', { text: 'foo' });

  const [entry] = added.body.memories;

  expect([
    await call(headers, 'PATCH', `/memory/${entry.id}`, { text: 'bar' }),
    await call(headers, 'PATCH', '/memory/baz', { text: 'bar' }),
  ]).toEqual([
    {
      body: {
        instructions: '',
        memories: [{ ...entry, text: 'bar', updatedAt: expect.any(Number) }],
        referenceChats: false,
      },
      status: 200,
    },
    { body: { error: 'Memory not found' }, status: 404 },
  ]);

  await call(headers, 'DELETE', `/memory/${entry.id}`);
});

test('the agent remembers, updates, and forgets facts', async () => {
  const headers = await signIn();

  script(toolCall('remember', { text: 'baz' }), fauxAssistantMessage('foo'));

  const remembered = await chat(headers, { content: 'foo' });

  const [{ id }] = (await call(headers, 'GET', '/memory')).body.memories;

  script(
    toolCall('memory_update', { id, text: 'qux' }),
    toolCall('memory_update', { id: 'bar', text: 'qux' }),
    fauxAssistantMessage('foo')
  );

  const updated = await chat(headers, { content: 'foo' });

  script(toolCall('forget', { id }), fauxAssistantMessage('foo'));

  const forgotten = await chat(headers, { content: 'foo' });

  expect({
    details: [
      ...(await toolDetails(headers, remembered)),
      ...(await toolDetails(headers, updated)),
      ...(await toolDetails(headers, forgotten)),
    ],
    memories: (await call(headers, 'GET', '/memory')).body.memories,
  }).toEqual({
    details: [
      { id, text: 'baz' },
      { id, text: 'qux' },
      {
        error: {
          issues: [],
          kind: 'failed',
          message: 'No memory has the id bar.',
        },
      },
      { id, text: 'qux' },
    ],
    memories: [],
  });
});

test('instructions and memories are added to the prompt', async () => {
  const [section] = memory.sections ?? [];

  const conversationId = await create(await signIn());

  const render = (doc: unknown) =>
    section?.render(
      {
        conversationId,
        read: { snapshot: async () => doc },
      } as unknown as Parameters<NonNullable<typeof section>['render']>[0],
      BACKGROUND_CONTEXT
    );

  expect([
    await render(undefined),
    await render({ instructions: '', memories: [] }),
    await render({
      instructions: 'foo',
      memories: [
        { createdAt: 0, id: 'bar', text: 'baz' },
        { createdAt: 0, id: 'qux', text: 'quux', updatedAt: 86_400_000 },
      ],
    }),
  ]).toEqual([
    undefined,
    undefined,
    "The user's custom instructions:\nfoo\n\nThings you remember about the user, with their ids for the memory_update and forget tools and the day each was saved or last changed:\n- [bar] baz (1970-01-01)\n- [qux] quux (1970-01-02)",
  ]);
});
