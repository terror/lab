import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { expect, test } from 'bun:test';

import { signIn } from '../../test/auth';
import {
  answer,
  call,
  chat,
  create,
  settle,
  toolDetails,
  toolOutputs,
} from '../../test/client';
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
        memories: [{ ...entry, text: 'bar' }],
        referenceChats: false,
      },
      status: 200,
    },
    { body: { error: 'Memory not found' }, status: 404 },
  ]);

  await call(headers, 'DELETE', `/memory/${entry.id}`);
});

async function remember(headers: Headers, decision: string) {
  script(
    toolCall('remember', { text: 'baz' }, 'bar'),
    fauxAssistantMessage('foo')
  );

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  await answer(headers, body.id, 'bar', decision);
  await settle(body.id);

  return body.id as number;
}

test('the agent remembers and forgets facts', async () => {
  const headers = await signIn();

  const remembered = await remember(headers, 'approved');

  const [{ id }] = (await call(headers, 'GET', '/memory')).body.memories;

  script(toolCall('forget', { id }), fauxAssistantMessage('foo'));

  const forgotten = await chat(headers, { content: 'foo' });

  expect({
    details: [
      ...(await toolDetails(headers, remembered)),
      ...(await toolDetails(headers, forgotten)),
    ],
    memories: (await call(headers, 'GET', '/memory')).body.memories,
  }).toEqual({
    details: [
      {
        approval: {
          action: 'Save a memory',
          decision: 'approved',
          summary: ['baz'],
        },
        id,
        text: 'baz',
      },
      { id, text: 'baz' },
    ],
    memories: [],
  });
});

test('the agent saves a memory only once the user approves', async () => {
  const headers = await signIn();

  const denied = await remember(headers, 'denied');

  expect({
    details: await toolDetails(headers, denied),
    memories: (await call(headers, 'GET', '/memory')).body.memories,
    outputs: await toolOutputs(headers, denied),
  }).toEqual({
    details: [
      {
        approval: {
          action: 'Save a memory',
          decision: 'denied',
          summary: ['baz'],
        },
      },
    ],
    memories: [],
    outputs: ['The user declined to save this memory.'],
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
      memories: [{ createdAt: 0, id: 'bar', text: 'baz' }],
    }),
  ]).toEqual([
    undefined,
    undefined,
    "The user's custom instructions:\nfoo\n\nThings you remember about the user, with their ids for the forget tool:\n- [bar] baz",
  ]);
});
