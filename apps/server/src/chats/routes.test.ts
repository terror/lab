import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { AgentDoc } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { expect, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import {
  call,
  create,
  failTitle,
  idle,
  listed,
  saying,
  settle,
} from '../../test/client';
import { script } from '../../test/models';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { toConversationId } from '../core/ids';
import { table } from '../http/table';

test('conversations require a session', async () => {
  expect(await call(new Headers(), 'GET', '/conversations')).toEqual({
    body: { error: 'Sign in to use Lab' },
    status: 401,
  });
});

test('conversations are created with the chosen model', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
    model: { id: 'anthropic/claude-haiku-5.5', provider: 'vercel-ai-gateway' },
    thinkingLevel: 'off',
  });

  const agent = await harness().snapshot(AgentDoc, body.id, BACKGROUND_CONTEXT);

  expect([agent?.model, agent?.thinkingLevel]).toEqual([
    { modelId: 'anthropic/claude-haiku-5.5', provider: 'vercel-ai-gateway' },
    'off',
  ]);
});

test('conversations are not listed when their first message fails', async () => {
  const headers = await signIn();

  const createConversation = harness().createConversation.bind(harness());

  let created = toConversationId(0);

  spyOn(harness(), 'createConversation').mockImplementationOnce(
    async (options, context) => {
      const conversation = await createConversation(options, context);

      created = conversation.id;

      spyOn(conversation, 'submit').mockRejectedValueOnce(new Error('foo'));

      return conversation;
    }
  );

  expect(
    await call(headers, 'POST', '/conversations', { content: 'foo' })
  ).toEqual({
    body: { error: 'Couldn’t finish that. Try again.' },
    status: 500,
  });

  expect(await call(headers, 'GET', '/conversations')).toEqual({
    body: { conversations: [], next: null },
    status: 200,
  });

  expect(
    await db
      .select({ id: schema.conversationDeletion.id })
      .from(schema.conversationDeletion)
      .where(eq(schema.conversationDeletion.id, created))
  ).toEqual([{ id: created }]);
});

test('conversations can be fetched', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const summary = {
    computer: null,
    forks: [],
    id,
    origin: null,
    owned: true,
    pinned: false,
    projectId: null,
    running: false,
    shared: null,
    sides: [],
    temporary: false,
    title: 'foo',
  };

  expect(await call(headers, 'GET', `/conversations/${id}`)).toEqual({
    body: summary,
    status: 200,
  });

  await call(headers, 'PATCH', `/conversations/${id}`, { pinned: true });

  expect(await call(headers, 'GET', `/conversations/${id}`)).toEqual({
    body: { ...summary, pinned: true },
    status: 200,
  });
});

test('conversations can be renamed', async () => {
  const headers = await signIn();

  const id = await create(headers);

  expect(
    await call(headers, 'PATCH', `/conversations/${id}`, { title: 'bar' })
  ).toEqual({ body: null, status: 204 });

  expect(await call(headers, 'GET', '/conversations')).toEqual({
    body: {
      conversations: [listed(id, { title: 'bar' })],
      next: null,
    },
    status: 200,
  });
});

test('conversations can be pinned', async () => {
  const headers = await signIn();

  const pinned = await create(headers);
  const recent = await create(headers);

  await call(headers, 'PATCH', `/conversations/${pinned}`, { pinned: true });

  const ids = async (filter: string) => {
    const { body } = await call(
      headers,
      'GET',
      `/conversations?filter=${filter}`
    );

    return body.conversations.map(
      ({ id, pinned: flag }: { id: number; pinned: boolean }) => [id, flag]
    );
  };

  expect({
    all: await ids('all'),
    patch: await call(headers, 'PATCH', `/conversations/${recent}`, {}),
    pinned: await ids('pinned'),
    recent: await ids('recent'),
  }).toEqual({
    all: [
      [recent, false],
      [pinned, true],
    ],
    patch: { body: { error: 'Nothing to update' }, status: 400 },
    pinned: [[pinned, true]],
    recent: [[recent, false]],
  });
});

test('a chat whose title can’t be asked for is still started once', async () => {
  const headers = await signIn();

  const createConversation = harness().createConversation.bind(harness());

  spyOn(harness(), 'createConversation').mockImplementationOnce(
    async (...args) => failTitle(await createConversation(...args))
  );

  const chat = { content: 'foo', requestId: crypto.randomUUID() };

  const start = () => call(headers, 'POST', '/conversations', chat);

  const first = await start();

  expect([first, await start()]).toEqual([
    { body: { id: expect.any(Number) }, status: 201 },
    first,
  ]);

  await idle(first.body.id);
});

test('a chat started twice with the same request is started once', async () => {
  const headers = await signIn();

  const chat = { content: 'foo', requestId: crypto.randomUUID() };

  const start = () => call(headers, 'POST', '/conversations', chat);

  const [first, second] = await Promise.all([start(), start()]);

  expect(second).toEqual(first);

  await idle(first.body.id);

  const { body } = await call(headers, 'GET', '/conversations');

  expect(body.conversations).toEqual([listed(first.body.id)]);

  await call(headers, 'DELETE', `/conversations/${first.body.id}`);

  expect((await start()).body.id).not.toBe(first.body.id);
});

test('commands pin, file, stop, retry and leave chats', async () => {
  const headers = await signIn();

  script(
    fauxAssistantMessage('', { errorMessage: 'foo', stopReason: 'error' })
  );

  const id = await create(headers);

  await settle(id);

  const {
    body: { project },
  } = await call(headers, 'POST', '/projects', { name: 'foo' });

  const say = saying(headers);

  const path = `/conversations/${id}`;

  const state = async () => {
    const { body } = await call(headers, 'GET', path);

    return [body.pinned, body.projectId];
  };

  script(fauxAssistantMessage('quux'));

  const retried = await say('chat_retry', 'POST', `${path}/retry`, {});

  await settle(id);

  expect([
    retried,
    await say('chat_retry', 'POST', `${path}/retry`, {}),
    await say('chat_pin', 'PATCH', path, { pinned: true }),
    await say('chat_move', 'PATCH', path, { projectId: project.id }),
    await state(),
    await say('chat_unpin', 'PATCH', path, { pinned: false }),
    await say('chat_take_out', 'PATCH', path, { projectId: null }),
    await state(),
    await say('chat_move', 'PATCH', path, { projectId: 999_999 }),
    await say('chat_compact', 'POST', `${path}/compact`),
    await say('chat_stop', 'POST', `${path}/abort`),
    await say('chat_leave', 'POST', `${path}/leave`),
  ]).toEqual([
    `Trying again. Run \`lab chats read ${id}\` to see it.`,
    '{"error":"The last answer didn’t fail"}',
    `Pinned chat ${id}`,
    `Moved chat ${id} into the project`,
    [true, project.id],
    `Unpinned chat ${id}`,
    `Took chat ${id} out of its project`,
    [false, null],
    '{"error":"Project not found"}',
    `Lab sums up chat ${id} if it’s long enough`,
    `Stopped chat ${id}`,
    '{"error":"You can’t leave your own chat"}',
  ]);
});

test('commands copy a chat and choose its model', async () => {
  const headers = await signIn();

  const id = await create(headers);

  await settle(id);

  const say = saying(headers);

  const path = `/conversations/${id}`;

  const choose = async (choice: object) =>
    say(
      'thinkingLevel' in choice ? 'chat_think' : 'chat_model',
      'PATCH',
      `${path}/model`,
      choice
    );

  const copied = await say('chat_fork', 'POST', `${path}/branches`, {
    kind: 'fork',
  });

  const [, copy] = /into the new chat (\d+)$/.exec(copied) ?? [];

  const answers = [
    await choose({
      model: 'vercel-ai-gateway/anthropic/claude-haiku-5.5',
    }),
    await choose({ thinkingLevel: 'off' }),
    await choose({
      model: 'vercel-ai-gateway/anthropic/claude-haiku-5.5',
    }),
    await choose({ thinkingLevel: 'high' }),
    await choose({ model: 'foo' }),
    await choose({ model: 'foo/bar' }),
    await choose({ thinkingLevel: 'foo' }),
    await choose({}),
  ];

  const agent = await harness().snapshot(
    AgentDoc,
    toConversationId(id),
    BACKGROUND_CONTEXT
  );

  expect({
    agent: [agent?.model, agent?.thinkingLevel],
    answers,
    copy: (await call(headers, 'GET', `/conversations/${copy}`)).status,
  }).toEqual({
    agent: [
      { modelId: 'anthropic/claude-haiku-5.5', provider: 'vercel-ai-gateway' },
      'off',
    ],
    answers: [
      `Chat ${id} now uses anthropic/claude-haiku-5.5`,
      `Thinking in chat ${id} is now off, with anthropic/claude-haiku-5.5`,
      `Chat ${id} now uses anthropic/claude-haiku-5.5, with thinking off`,
      '{"error":"anthropic/claude-haiku-5.5 always thinks the same amount"}',
      '{"error":"Name a model the way `lab models` does"}',
      '{"error":"This model isn’t available. Choose another one."}',
      expect.stringMatching(/^{"error":"Invalid option: expected one of/),
      '{"error":"Choose a model or how much Lab thinks"}',
    ],
    copy: 200,
  });
});

test('commands list, find, rename and trash chats', async () => {
  const headers = await signIn();

  const id = await create(headers);

  await idle(toConversationId(id));

  const say = saying(headers);

  const path = `/conversations/${id}`;

  expect([
    await say('chat_rename', 'PATCH', path, { title: 'bar baz' }),
    await say('chat_list', 'GET', '/conversations?limit=20'),
    await say('chat_search', 'GET', '/search?q=bar+baz'),
    await say('chat_delete', 'DELETE', path),
    await say('chat_list', 'GET', '/conversations?limit=20'),
    await say('chat_search', 'GET', '/search?q=bar+baz'),
    await say('chat_delete', 'DELETE', path),
  ]).toEqual([
    `Renamed chat ${id}`,
    table(['Chat', 'Title', ''], [[String(id), 'bar baz', 'New']], ''),
    table(['Chat', 'Title', 'Match'], [[String(id), 'bar baz', '']], ''),
    `Moved chat ${id} to the trash`,
    'No chats yet',
    'No chats match',
    '{"error":"Conversation not found"}',
  ]);
});
