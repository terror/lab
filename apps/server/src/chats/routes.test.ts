import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { contentText, fauxAssistantMessage } from '@earendil-works/pi-ai';
import { AgentDoc } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { expect, setSystemTime, spyOn, test } from 'bun:test';
import { eq, inArray } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import {
  call,
  chat,
  create,
  entries,
  idle,
  listed,
  pendingToolCall,
  pretendRunning,
  raw,
  settle,
  stopsQuickly,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { toConversationId } from '../core/ids';
import { conversationOwner } from '../core/records';
import { models } from '../models/models';
import { MESSAGE_LENGTH } from './messages';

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

test('messages longer than the limit are rejected', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const [first] = await entries(headers, id);

  const content = 'a'.repeat(MESSAGE_LENGTH + 1);

  const rejected = {
    body: { error: 'This message is too long' },
    status: 400,
  };

  expect(
    await Promise.all([
      call(headers, 'POST', '/conversations', { content }),
      call(headers, 'POST', `/conversations/${id}/messages`, { content }),
      call(headers, 'POST', `/conversations/${id}/branches`, {
        content,
        entryId: first!.id,
        kind: 'edit',
      }),
    ])
  ).toEqual([rejected, rejected, rejected]);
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

test('messages need text or an attachment', async () => {
  const headers = await signIn();

  expect(
    await call(headers, 'POST', '/conversations', { content: ' ' })
  ).toEqual({
    body: { error: 'A message needs text or an attachment' },
    status: 400,
  });
});

test('images need a model that reads them', async () => {
  const headers = await signIn();

  const image = {
    data: 'Zm9v',
    mimeType: 'image/png',
    name: 'foo',
    type: 'image',
  };

  expect(
    await call(headers, 'POST', '/conversations', {
      attachments: [image],
      content: 'foo',
      model: { id: 'alibaba/qwen3-coder', provider: 'vercel-ai-gateway' },
    })
  ).toEqual({ body: { error: 'This model can’t read images' }, status: 400 });

  const id = await create(headers);

  await call(headers, 'PUT', `/conversations/${id}/model`, {
    id: 'alibaba/qwen3-coder',
    provider: 'vercel-ai-gateway',
  });

  expect(
    await call(headers, 'POST', `/conversations/${id}/messages`, {
      attachments: [image],
      content: 'bar',
    })
  ).toEqual({ body: { error: 'This model can’t read images' }, status: 400 });

  await call(headers, 'PUT', `/conversations/${id}/model`, {
    id: 'anthropic/claude-haiku-5.5',
    provider: 'vercel-ai-gateway',
  });

  expect(
    await call(headers, 'POST', `/conversations/${id}/messages`, {
      attachments: [image],
      content: 'bar',
    })
  ).toEqual({ body: { id: expect.any(Number) }, status: 202 });

  await idle(id);
});

test('messages are added to the transcript', async () => {
  const headers = await signIn();

  const id = await create(headers);

  expect(
    await call(headers, 'POST', `/conversations/${id}/messages`, {
      content: 'bar',
    })
  ).toEqual({ body: { id: expect.any(Number) }, status: 202 });

  await idle(id);

  const items = await entries(headers, id);

  expect(
    items.flatMap(({ kind, data }) =>
      kind === 'lab.message' ? [(data as { text: string }).text] : []
    )
  ).toEqual(['foo', 'bar']);
});

test('conversations are listed by their latest message', async () => {
  const headers = await signIn();

  const first = await create(headers);
  const second = await create(headers);

  await call(headers, 'POST', `/conversations/${first}/messages`, {
    content: 'bar',
  });

  await idle(first);

  expect(await call(headers, 'GET', '/conversations')).toEqual({
    body: {
      conversations: [listed(first), listed(second)],
      next: null,
    },
    status: 200,
  });
});

test('conversations are listed in pages', async () => {
  const headers = await signIn();

  const first = await create(headers);
  const second = await create(headers);

  const page = await call(headers, 'GET', '/conversations?limit=1');

  expect(page).toEqual({
    body: {
      conversations: [listed(second)],
      next: expect.any(String),
    },
    status: 200,
  });

  expect(
    await call(
      headers,
      'GET',
      `/conversations?limit=1&cursor=${page.body.next}`
    )
  ).toEqual({
    body: {
      conversations: [listed(first)],
      next: null,
    },
    status: 200,
  });
});

function cursor(values: string[]) {
  return Buffer.from(JSON.stringify([values, 1])).toString('base64url');
}

test('tampered cursors are rejected', async () => {
  const headers = await signIn();

  const statuses = await Promise.all(
    [
      `/conversations?cursor=${cursor(['foo'])}`,
      `/conversations?sort=title&cursor=${cursor(['foo', 'bar'])}`,
      `/conversations?sort=title&cursor=${cursor(['true', '\0'])}`,
      '/library?cursor=99999999999999999.1.0',
    ].map((path) => call(headers, 'GET', path))
  );

  expect(statuses).toEqual(
    Array.from({ length: 4 }, () => ({
      body: { error: 'Invalid cursor' },
      status: 400,
    }))
  );
});

test('paging continues after the cursor chat is deleted', async () => {
  const headers = await signIn();

  const first = await create(headers);
  const second = await create(headers);

  const page = await call(headers, 'GET', '/conversations?limit=1');

  await call(headers, 'DELETE', `/conversations/${second}`);

  expect(
    await call(
      headers,
      'GET',
      `/conversations?limit=1&cursor=${page.body.next}`
    )
  ).toEqual({
    body: {
      conversations: [listed(first)],
      next: null,
    },
    status: 200,
  });
});

test('conversations can be listed by creation', async () => {
  const headers = await signIn();

  const first = await create(headers);
  const second = await create(headers);

  await call(headers, 'POST', `/conversations/${first}/messages`, {
    content: 'bar',
  });

  const page = await call(
    headers,
    'GET',
    '/conversations?sort=created&limit=1'
  );

  expect(page).toEqual({
    body: {
      conversations: [listed(second)],
      next: expect.any(String),
    },
    status: 200,
  });

  expect(
    await call(
      headers,
      'GET',
      `/conversations?sort=created&limit=1&cursor=${page.body.next}`
    )
  ).toEqual({
    body: {
      conversations: [listed(first)],
      next: null,
    },
    status: 200,
  });
});

test('attachment names are escaped in the prompt', async () => {
  const headers = await signIn();

  const id = await chat(headers, {
    attachments: [{ name: 'foo"<bar>&', text: 'baz', type: 'file' }],
    content: 'foo',
  });

  const items = await entries(headers, id);

  expect(
    items.find(({ kind }) => kind === 'lab.message')?.model?.[0]?.content
  ).toBe('foo\n\n<file name="foo&quot;&lt;bar&gt;&amp;">\nbaz\n</file>');
});

test('conversations can be listed by title', async () => {
  const headers = await signIn();

  const first = await create(headers);
  const second = await create(headers);
  const third = await create(headers);

  await call(headers, 'PATCH', `/conversations/${first}`, { title: 'bar' });
  await call(headers, 'PATCH', `/conversations/${second}`, { title: 'Qux' });

  await settle();

  await db
    .update(schema.conversation)
    .set({ title: null })
    .where(eq(schema.conversation.id, third));

  const page = await call(headers, 'GET', '/conversations?sort=title&limit=2');

  expect(page).toEqual({
    body: {
      conversations: [
        listed(first, { title: 'bar' }),
        listed(second, { title: 'Qux' }),
      ],
      next: expect.any(String),
    },
    status: 200,
  });

  expect(
    await call(
      headers,
      'GET',
      `/conversations?sort=title&limit=2&cursor=${page.body.next}`
    )
  ).toEqual({
    body: {
      conversations: [listed(third, { title: null })],
      next: null,
    },
    status: 200,
  });
});

test('running conversations are marked in the list', async () => {
  const headers = await signIn();

  const id = await create(headers);

  await pretendRunning(id);

  expect(await call(headers, 'GET', '/conversations')).toEqual({
    body: {
      conversations: [listed(id, { running: true, unread: false })],
      next: null,
    },
    status: 200,
  });
});

test('read conversations are not unread', async () => {
  const headers = await signIn();

  const id = await create(headers);

  expect(await call(headers, 'POST', `/conversations/${id}/read`)).toEqual({
    body: null,
    status: 204,
  });

  expect(await call(headers, 'GET', '/conversations')).toEqual({
    body: {
      conversations: [listed(id, { unread: false })],
      next: null,
    },
    status: 200,
  });
});

test('messages can steer the running answer', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  if (!conversation) {
    throw new Error('missing conversation');
  }

  const submit = spyOn(conversation, 'submit');

  await settle();

  spyOn(harness(), 'conversation').mockResolvedValueOnce(conversation);

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'bar',
    steer: true,
  });

  expect(submit).toHaveBeenCalledWith(
    {
      content: 'bar',
      entry: { data: { files: [], text: 'bar' }, kind: 'lab.message' },
      type: 'input',
      whenBusy: 'steer',
    },
    BACKGROUND_CONTEXT
  );
});

test('queued messages can be cancelled', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const { body } = await call(
    headers,
    'POST',
    `/conversations/${id}/messages`,
    {
      content: 'bar',
    }
  );

  await idle(id);

  expect(
    await call(headers, 'DELETE', `/conversations/${id}/submissions/${body.id}`)
  ).toEqual({ body: { error: 'Message was already sent' }, status: 409 });

  expect(
    await call(headers, 'DELETE', `/conversations/${id}/submissions/999999`)
  ).toEqual({ body: { error: 'Message not found' }, status: 404 });

  const abort = spyOn(harness(), 'abortSubmission').mockResolvedValueOnce(
    'aborted'
  );

  expect(
    await call(headers, 'DELETE', `/conversations/${id}/submissions/${body.id}`)
  ).toEqual({ body: null, status: 204 });

  expect(abort).toHaveBeenCalledWith(body.id, BACKGROUND_CONTEXT, id);
});

test('stopping an answer returns the messages it withdrew', async () => {
  const headers = await signIn();

  script(toolCall('ask_user', { options: ['foo', 'bar'], question: 'baz' }));

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  await pendingToolCall(headers, body.id);

  const draft = {
    attachments: [{ name: 'foo', text: 'bar', type: 'file' }],
    content: 'baz',
  };

  await call(headers, 'POST', `/conversations/${body.id}/messages`, draft);

  expect(
    await call(headers, 'POST', `/conversations/${body.id}/abort`)
  ).toEqual({ body: { withdrawn: [draft] }, status: 200 });
});

test('conversations can be fetched', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const summary = {
    forks: [],
    id,
    owned: true,
    pinned: false,
    projectId: null,
    running: false,
    shared: null,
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

test('deleted conversations go to the trash until purged', async () => {
  const headers = await signIn();

  const [kept, restored, purged] = [
    await create(headers),
    await create(headers),
    await create(headers),
  ];

  await settle();

  for (const id of [restored, purged, kept]) {
    await call(headers, 'DELETE', `/conversations/${id}`);
  }

  const trashed = await call(headers, 'GET', '/trash');

  await call(headers, 'POST', `/trash/conversation/${restored}/restore`);

  const purge = await call(headers, 'DELETE', `/trash/conversation/${purged}`);

  const after = await call(headers, 'GET', '/trash');

  const hidden = await call(headers, 'GET', `/conversations/${kept}`);

  const emptied = await call(headers, 'DELETE', '/trash');

  const tombstones = await db
    .select({ id: schema.conversationDeletion.id })
    .from(schema.conversationDeletion)
    .where(inArray(schema.conversationDeletion.id, [kept, restored, purged]));

  expect({
    after: after.body.items.map(({ id }: { id: number }) => id),
    emptied: emptied.body,
    hidden,
    again: (await call(headers, 'DELETE', `/trash/conversation/${purged}`))
      .status,
    listed: (
      await call(headers, 'GET', '/conversations')
    ).body.conversations.map(({ id }: { id: number }) => id),
    purge,
    tombstones: tombstones.map(({ id }) => id).toSorted((a, b) => a - b),
    trash: (await call(headers, 'GET', '/trash')).body.items,
    trashed: trashed.body.items.map(
      ({ id, kind, title }: { id: number; kind: string; title: string }) => [
        id,
        kind,
        title,
      ]
    ),
  }).toEqual({
    after: [kept],
    again: 404,
    emptied: { chats: [kept] },
    hidden: { body: { error: 'Conversation not found' }, status: 404 },
    listed: [restored],
    purge: { body: { chats: [purged] }, status: 200 },
    tombstones: [kept, purged].toSorted((a, b) => a - b),
    trash: [],
    trashed: [
      [kept, 'conversation', 'foo'],
      [purged, 'conversation', 'foo'],
      [restored, 'conversation', 'foo'],
    ],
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

test('attachments must fit the model context window', async () => {
  const headers = await signIn();

  const id = await create(headers);

  expect(
    await call(headers, 'POST', `/conversations/${id}/messages`, {
      attachments: [
        { name: 'foo.txt', text: 'x'.repeat(256_001), type: 'file' },
      ],
      content: 'bar',
    })
  ).toEqual({
    body: {
      error: 'These files have too much text for anthropic/claude-sonnet-5.5',
    },
    status: 400,
  });
});

test('images are served by url instead of inline', async () => {
  const headers = await signIn();

  const id = await chat(headers, {
    attachments: [
      { data: 'Zm9v', mimeType: 'image/png', name: 'foo.png', type: 'image' },
    ],
    content: 'bar',
    model: { id: 'anthropic/claude-haiku-5.5', provider: 'vercel-ai-gateway' },
  });

  const items = await entries(headers, id);

  const opening = await call(headers, 'GET', `/conversations/${id}/view`);

  const message = items.find(({ kind }) => kind === 'lab.message');

  const image = await raw(
    headers,
    `/conversations/${id}/entries/${message?.id}/images/0`
  );

  const missing = await raw(
    headers,
    `/conversations/${id}/entries/${message?.id}/images/1`
  );

  expect({
    content: message?.model?.[0]?.content,
    image: [image.headers.get('content-type'), await image.text()],
    missing: missing.status,
    opening: opening.body,
  }).toEqual({
    content: [
      { text: 'bar', type: 'text' },
      { data: '', mimeType: 'image/png', type: 'image' },
    ],
    image: ['image/png', 'foo'],
    missing: 404,
    opening: {
      view: {
        conversation: expect.objectContaining({ id }),
        docs: expect.any(Object),
        entries: items,
      },
    },
  });
});

test('unread conversations from the last day are listed with a preview', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const old = await create(headers);

  await settle();

  await db
    .update(schema.conversation)
    .set({ lastMessageAt: new Date(0) })
    .where(eq(schema.conversation.id, old));

  await db
    .update(schema.messageText)
    .set({ createdAt: new Date(0) })
    .where(eq(schema.messageText.conversationId, old));

  const ownerId = (await conversationOwner(id)) ?? '';

  await db.insert(schema.scheduledTask).values({
    conversationId: id,
    cron: '0 9 * * *',
    description: 'foo',
    ownerId,
    prompt: 'foo',
    timezone: 'UTC',
    title: 'foo',
  });

  const { body } = await call(headers, 'GET', '/conversations/unread');

  expect(body).toEqual({
    chats: [
      {
        failure: null,
        finishedAt: body.chats[0].finishedAt,
        id,
        preview: 'foo',
        projectId: null,
        scheduled: true,
        title: 'foo',
      },
    ],
    runs: [],
    waiting: [],
  });

  await call(headers, 'POST', `/conversations/${id}/read`);

  expect(await call(headers, 'GET', '/conversations/unread')).toEqual({
    body: { chats: [], runs: [], waiting: [] },
    status: 200,
  });
});

test('running conversations are listed with their start and plan step instead of as unread', async () => {
  const headers = await signIn();

  script(
    toolCall('plan_update', {
      steps: [
        { status: 'done', text: 'foo' },
        { status: 'active', text: 'bar' },
        { status: 'pending', text: 'baz' },
      ],
    }),
    fauxAssistantMessage('qux')
  );

  const id = await create(headers);

  await pretendRunning(id);

  const { body } = await call(headers, 'GET', '/conversations/unread');

  expect([typeof body.runs[0].startedAt, body]).toEqual([
    'string',
    {
      chats: [],
      runs: [
        {
          id,
          projectId: null,
          startedAt: body.runs[0].startedAt,
          step: { count: 3, index: 2, label: 'bar' },
          title: 'foo',
          tool: null,
        },
      ],
      waiting: [],
    },
  ]);
});

test('a chat can be compacted with the helper model', async () => {
  const headers = await signIn();

  const id = await create(headers);

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'bar',
  });

  await idle(id);

  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  await conversation?.configure(
    { compaction: { keepRecentTokens: 1 } },
    BACKGROUND_CONTEXT
  );

  const compacted = await call(headers, 'POST', `/conversations/${id}/compact`);

  await settle(id);

  const items = await entries(headers, id);

  const kinds = await db
    .select({ kind: schema.usageEvent.kind, model: schema.usageEvent.model })
    .from(schema.usageEvent)
    .where(eq(schema.usageEvent.conversationId, id));

  expect({
    compacted: compacted.status,
    entries: items
      .filter(({ kind }) => kind === 'pi.compaction')
      .map(({ kind }) => kind),
    usage: kinds.filter(({ kind }) => kind === 'compaction'),
  }).toEqual({
    compacted: 202,
    entries: ['pi.compaction'],
    usage: [{ kind: 'compaction', model: 'anthropic/claude-haiku-5.5' }],
  });
});

test('a summary that was cut off is written again by the chat’s own model', async () => {
  setSystemTime(new Date());

  const headers = await signIn();

  script(
    toolCall('chat_search', { query: 'foo' }),
    fauxAssistantMessage('bar')
  );

  const id = await chat(headers, { content: 'foo' });

  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  await conversation?.configure(
    { compaction: { keepRecentTokens: 1 } },
    BACKGROUND_CONTEXT
  );

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'baz',
  });

  await idle(id);

  const complete = spyOn(models, 'completeSimple').mockResolvedValueOnce(
    fauxAssistantMessage('qux', { stopReason: 'length' })
  );

  await call(headers, 'POST', `/conversations/${id}/compact`);

  await settle(id);

  const items = await entries(headers, id);

  const usage = await db
    .select({ kind: schema.usageEvent.kind, model: schema.usageEvent.model })
    .from(schema.usageEvent)
    .where(eq(schema.usageEvent.conversationId, id))
    .orderBy(schema.usageEvent.model);

  expect({
    kept: JSON.stringify(
      items.filter(({ kind }) => kind === 'pi.compaction')
    ).includes('qux'),
    transcript: contentText(
      complete.mock.calls[0]?.[1].messages[0]?.content ?? '',
      ''
    ),
    usage: usage.filter(({ kind }) => kind === 'compaction'),
  }).toEqual({
    kept: false,
    transcript: [
      'user: foo',
      'system: ',
      'assistant: [called chat_search with {"query":"foo"}]',
      'tool chat_search: Referencing other chats is turned off. The user can turn it on in Settings → Memory.',
      'assistant: bar',
      'user: baz',
    ].join('\n\n'),
    usage: [
      { kind: 'compaction', model: 'anthropic/claude-sonnet-5.5' },
      { kind: 'compaction', model: 'faux-1' },
    ],
  });
});

test('stopping a chat cancels its compaction', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  await conversation?.configure(
    { compaction: { keepRecentTokens: 1 } },
    BACKGROUND_CONTEXT
  );

  const started = Promise.withResolvers<AbortSignal | undefined>();

  spyOn(models, 'completeSimple').mockImplementation(
    (_model, _context, options) => {
      started.resolve(options?.signal);

      return new Promise((_resolve, reject) => {
        options?.signal?.addEventListener('abort', () =>
          reject(options.signal?.reason)
        );
      });
    }
  );

  await call(headers, 'POST', `/conversations/${id}/compact`);

  const signal = await started.promise;

  await stopsQuickly(headers, id);

  expect(signal?.aborted).toBe(true);
});
