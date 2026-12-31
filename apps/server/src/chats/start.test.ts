import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  type AssistantMessage,
  contentText,
  fauxAssistantMessage,
} from '@earendil-works/pi-ai';
import { LiveDoc } from '@earendil-works/pi-durable';
import { plainTitle } from '@lab/harness';
import { expect, spyOn, test } from 'bun:test';

import { signIn } from '../../test/auth';
import {
  answer,
  branch,
  call,
  chat,
  entries,
  idle,
  listed,
  pendingToolCall,
  settle,
  toolOutputs,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { person } from '../../test/people';
import { credentials } from '../core/credentials';
import { harness } from '../core/harness';
import { modelChange, models, requireDefaultModel } from '../models/models';
import { startPipelines } from '../pipelines';
import { openLabHarness } from '../runtime';
import { createChat, startChat } from './start';

test('titles are written by the helper model from a short transcript', async () => {
  const complete = spyOn(models, 'completeSimple');

  await chat(await signIn(), {
    content: 'foo'.repeat(1_000),
    model: { id: 'alibaba/qwen3-coder', provider: 'vercel-ai-gateway' },
  });

  const [model, request] = complete.mock.calls.at(-1) ?? [];

  expect({
    model: model?.id,
    transcript: contentText(request?.messages[0]?.content ?? '', '').split(
      '\n\n'
    )[0],
  }).toEqual({
    model: 'anthropic/claude-haiku-5.5',
    transcript: `user: ${'foo'.repeat(1_000).slice(0, 2_000)}`,
  });
});

test('the chat’s own model writes the title when the helper model fails', async () => {
  const complete = spyOn(models, 'completeSimple').mockResolvedValueOnce(
    fauxAssistantMessage('', { errorMessage: 'foo', stopReason: 'error' })
  );

  const headers = await signIn();

  const id = await chat(headers, {
    content: 'foo',
    model: { id: 'alibaba/qwen3-coder', provider: 'vercel-ai-gateway' },
  });

  expect({
    models: complete.mock.calls.map(([model]) => model.id),
    title: (await call(headers, 'GET', `/conversations/${id}`)).body.title,
  }).toEqual({
    models: ['anthropic/claude-haiku-5.5', 'alibaba/qwen3-coder'],
    title: 'foo',
  });
});

test('a title cut off by an error is not kept', async () => {
  spyOn(models, 'completeSimple').mockResolvedValue(
    fauxAssistantMessage('foo b', { errorMessage: 'bar', stopReason: 'error' })
  );

  const headers = await signIn();

  const id = await chat(headers, { content: 'foo' });

  expect(
    (await call(headers, 'GET', `/conversations/${id}`)).body.title
  ).toBeNull();
});

test('a fork is titled from where it starts unless it was renamed first', async () => {
  const headers = await signIn();

  const id = await chat(headers, { content: 'foo' });

  const complete = spyOn(models, 'completeSimple');

  const retitle = async (title?: string) => {
    const forked = await branch(headers, id, { kind: 'fork' });

    if (title) {
      await call(headers, 'PATCH', `/conversations/${forked}`, { title });
    }

    complete.mockResolvedValueOnce(fauxAssistantMessage('bar'));

    await call(headers, 'POST', `/conversations/${forked}/messages`, {
      content: 'baz',
    });

    await settle(forked);

    return (await call(headers, 'GET', `/conversations/${forked}`)).body.title;
  };

  expect([await retitle(), await retitle('qux')]).toEqual(['bar', 'qux']);

  expect(
    complete.mock.calls.map(([, request]) =>
      contentText(request.messages[0]?.content ?? '', '')
    )
  ).toEqual(['assistant: foo\n\nuser: baz\n\nassistant: foo']);
});

test('a rename during title generation is kept', async () => {
  const headers = await signIn();

  const complete = models.completeSimple.bind(models);

  const { promise: created, resolve } = Promise.withResolvers<number>();

  spyOn(models, 'completeSimple').mockImplementationOnce(async (...args) => {
    await call(headers, 'PATCH', `/conversations/${await created}`, {
      title: 'bar',
    });

    return complete(...args);
  });

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  resolve(body.id);

  await idle(body.id);

  expect(
    (await call(headers, 'GET', `/conversations/${body.id}`)).body.title
  ).toBe('bar');
});

test('a chat stopped before it answers still gets a title', async () => {
  const headers = await signIn();

  script(toolCall('ask_user', { options: ['bar', 'baz'], question: 'foo' }));

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  await pendingToolCall(headers, body.id);

  await call(headers, 'POST', `/conversations/${body.id}/abort`);

  await idle(body.id);

  expect(
    (await call(headers, 'GET', `/conversations/${body.id}`)).body.title
  ).toBe('foo');
});

test('stopping a chat over and over asks for one title', async () => {
  const headers = await signIn();

  const complete = models.completeSimple.bind(models);

  const helper = spyOn(models, 'completeSimple').mockImplementation(
    async (...args) => {
      await Bun.sleep(100);

      return complete(...args);
    }
  );

  script(toolCall('ask_user', { options: ['bar', 'baz'], question: 'foo' }));

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  await pendingToolCall(headers, body.id);

  for (let stop = 0; stop < 3; stop++) {
    await call(headers, 'POST', `/conversations/${body.id}/abort`);
  }

  await idle(body.id);

  expect(helper).toHaveBeenCalledTimes(1);
});

test('a title is asked for again only when the first try failed', async () => {
  const headers = await signIn();

  const attempt = async (first: AssistantMessage) => {
    const helper = spyOn(models, 'completeSimple').mockImplementationOnce(
      async () => {
        await Bun.sleep(100);

        return first;
      }
    );

    helper.mockClear();

    const id = await chat(headers, {
      content: 'foo',
      model: {
        id: 'anthropic/claude-haiku-5.5',
        provider: 'vercel-ai-gateway',
      },
    });

    const { title } = (await call(headers, 'GET', `/conversations/${id}`)).body;

    return [helper.mock.calls.length, title];
  };

  expect([
    await attempt(fauxAssistantMessage('bar')),
    await attempt(
      fauxAssistantMessage('', { errorMessage: 'bar', stopReason: 'error' })
    ),
  ]).toEqual([
    [1, 'bar'],
    [2, 'foo'],
  ]);
});

function plain(value: string, expected: string) {
  expect(plainTitle(value)).toBe(expected);
}

test('generated titles are plain text', () => {
  plain('**Foo Bar**', 'Foo Bar');
  plain('"Foo Bar."', 'Foo Bar');
  plain('# Foo `bar`', 'Foo bar');
  plain('Foo\nBar', 'Foo');
  plain('foo_bar __baz__', 'foo_bar baz');
  plain('Foo "bar"', 'Foo "bar"');
});

async function agentChat(headers: Headers, content = 'foo') {
  const { body } = await call(headers, 'GET', '/auth/get-session');

  const { model } = await requireDefaultModel();

  return createChat(body.user.id, {
    change: modelChange(model),
    draft: {
      attachments: [],
      content,
      writer: { kind: 'agent', name: 'bar' },
    },
  });
}

test('a chat cut off while it starts is made again only without its message', async () => {
  const { headers, id: ownerId } = await person();

  const { model } = await requireDefaultModel();

  const again = async (requestId: string) =>
    (
      await call(headers, 'POST', '/conversations', {
        content: 'foo',
        requestId,
      })
    ).body.id;

  const [sent, unsent] = [crypto.randomUUID(), crypto.randomUUID()];

  const started = await createChat(ownerId, {
    change: modelChange(model),
    draft: {
      attachments: [],
      content: 'foo',
      requestId: sent,
      writer: { kind: 'owner' },
    },
  });

  const empty = await startChat(
    ownerId,
    await harness().createConversation(
      { ownership: { kind: 'ownerless' } },
      BACKGROUND_CONTEXT
    ),
    { requestId: unsent },
    async () => undefined
  );

  const restarted = await again(unsent);

  expect({
    restarted: [restarted === empty, (await again(unsent)) === restarted],
    started: await again(sent),
  }).toEqual({ restarted: [false, true], started });
});

async function waiting(headers: Headers) {
  for (let attempt = 0; attempt < 250; attempt += 1) {
    const { body } = await call(headers, 'GET', '/conversations/unread');

    if (body.waiting.length > 0) {
      return body;
    }

    await Bun.sleep(20);
  }

  throw new Error('Not waiting');
}

test('an agent’s chats stay out of your lists and what Lab looks up', async () => {
  const headers = await signIn();

  await call(headers, 'PATCH', '/memory', { referenceChats: true });

  const id = await agentChat(headers, 'zebra');

  await settle(id);

  script(
    toolCall('chat_search', { query: 'zebra' }),
    toolCall('chat_search', {}),
    toolCall('chat_read', { id }),
    fauxAssistantMessage('baz')
  );

  const own = await chat(headers, { content: 'foo' });

  const list = async (filter: string) =>
    (await call(headers, 'GET', `/conversations?filter=${filter}`)).body
      .conversations;

  const before = [await list('all'), await list('recent')];

  const unread = await call(headers, 'GET', '/conversations/unread');

  await call(headers, 'PATCH', `/conversations/${id}`, { pinned: true });

  expect({
    before,
    pinned: await list('all'),
    read: await toolOutputs(headers, own),
    unread: unread.body.chats.map((item: { id: number }) => item.id),
  }).toEqual({
    before: [[listed(own)], [listed(own)]],
    pinned: [listed(own), listed(id, { pinned: true })],
    read: [
      'No matching chats.',
      'No matching chats.',
      `No chat has the id ${id}.`,
    ],
    unread: [own],
  });
});

test('an agent’s chat reaches you only for what you have to approve', async () => {
  const headers = await signIn();

  script(
    toolCall('ask_user', { options: ['bar', 'baz'], question: 'foo' }, 'one'),
    toolCall('project_create', { name: 'bar' }, 'two'),
    fauxAssistantMessage('qux')
  );

  const id = await agentChat(headers);

  const path = `/conversations/${id}/answers`;

  const reply = { answer: 'bar', callId: 'one' };

  while ((await call(headers, 'POST', path, reply)).status !== 204) {
    expect((await call(headers, 'GET', '/conversations/unread')).body).toEqual({
      asides: [],
      chats: [],
      messages: [],
      runs: [],
      waiting: [],
    });

    await Bun.sleep(100);
  }

  const news = await waiting(headers);

  await answer(headers, id, 'two', 'denied');

  await settle(id);

  expect(news).toEqual({
    asides: [],
    chats: [],
    messages: [],
    runs: [],
    waiting: [
      {
        ask: {
          action: 'Create a project',
          callId: 'two',
          kind: 'approval',
          summary: ['bar'],
        },
        id,
        projectId: null,
        title: 'foo',
      },
    ],
  });
});

async function lastAnswer(headers: Headers, id: number) {
  const last = (await entries(headers, id)).at(-1)?.model?.at(-1);

  return contentText(last?.content as AssistantMessage['content'], '');
}

test('an answer cut off by a restart carries on', async () => {
  const headers = await signIn();

  const arrived = Promise.withResolvers<void>();

  script(async (_context, options) => {
    arrived.resolve();

    await new Promise((resolve) => {
      options?.signal?.addEventListener('abort', resolve);
    });

    return fauxAssistantMessage('foo');
  }, fauxAssistantMessage('bar'));

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'baz',
  });

  await arrived.promise;

  await harness().close(BACKGROUND_CONTEXT);
  await openLabHarness();

  startPipelines();
  harness().resume();

  await settle(body.id);

  expect(await lastAnswer(headers, body.id)).toBe('bar');
});

test('an answer is tried again when Lab’s keys can’t be read', async () => {
  const headers = await signIn();

  const id = await chat(headers, { content: 'foo' });

  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  script(fauxAssistantMessage('bar'));

  const read = spyOn(credentials, 'read').mockRejectedValue(
    new Error('Database connection lost while looking up Lab’s keys.')
  );

  await conversation?.submit(
    { content: 'qux', type: 'input' },
    BACKGROUND_CONTEXT
  );

  const failure = async (): Promise<string> => {
    const live = await harness().snapshot(LiveDoc, id, BACKGROUND_CONTEXT);

    if (live?.generation?.retry) {
      return live.generation.retry.error;
    }

    await Bun.sleep(5);

    return failure();
  };

  const failed = await failure();

  read.mockRestore();

  await settle(id);

  expect([failed, await lastAnswer(headers, id)]).toEqual([
    expect.stringContaining('Database connection lost'),
    'bar',
  ]);
});
