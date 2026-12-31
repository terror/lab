import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { type Message, fauxAssistantMessage } from '@earendil-works/pi-ai';
import { AgentDoc, type ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { ArtifactsDoc } from '@lab/harness';
import { expect, onTestFinished, setSystemTime, spyOn, test } from 'bun:test';
import { and, asc, eq, inArray } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import {
  branch,
  call,
  chat,
  create,
  entries,
  idle,
  pretendRunning,
  raw,
  spent,
  type Item,
  forks,
  upload,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { person } from '../../test/people';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { toConversationId } from '../core/ids';
import { conversationOwner } from '../core/records';
import { FIRST_WORKSPACE } from '../core/workspaces';
import { env } from '../env';
import { branchChat, branchSchema } from './branches';
import { startChat } from './start';

function messages(items: readonly Item[]) {
  return items.flatMap(({ conversationId, data, kind, model }) =>
    kind === 'lab.message' ? [[conversationId, data, model?.[0]?.content]] : []
  );
}

function rows(
  table: typeof schema.libraryItem | typeof schema.messageText,
  ids: ConversationId[]
) {
  return db
    .select({ conversationId: table.conversationId, entryId: table.entryId })
    .from(table)
    .where(inArray(table.conversationId, ids))
    .orderBy(asc(table.entryId));
}

test('a reply is retried with another model in a branch beside the original', async () => {
  const headers = await signIn();

  const { body: created } = await call(headers, 'POST', '/projects', {
    name: 'foo',
  });

  const id = await chat(headers, {
    attachments: [{ name: 'foo.txt', text: 'bar', type: 'file' }],
    content: 'foo',
    projectId: created.project.id,
  });

  const original = await entries(headers, id);

  const [message, system, reply] = original;

  const retried = await branch(headers, id, {
    entryId: reply!.id,
    kind: 'retry',
    model: { id: 'anthropic/claude-haiku-5.5', provider: 'vercel-ai-gateway' },
  });

  const items = await entries(headers, retried);

  const answer = items.at(-1)!.id;

  const ids = [id, retried];

  const fork = { after: system!.id, chats: [id, retried] };

  expect({
    branch: items.map(({ conversationId, kind, model }) => [
      conversationId,
      kind,
      model?.[0]?.model,
    ]),
    forks: [await forks(headers, id), await forks(headers, retried)],
    history: await rows(schema.messageText, ids),
    library: await rows(schema.libraryItem, ids),
    original: await entries(headers, id),
    row: await db
      .select({
        ownerId: schema.conversation.ownerId,
        parentEntryId: schema.conversation.parentEntryId,
        parentId: schema.conversation.parentId,
        projectId: schema.conversation.projectId,
        title: schema.conversation.title,
      })
      .from(schema.conversation)
      .where(eq(schema.conversation.id, retried)),
    usage: await db
      .select({
        conversationId: schema.usageEvent.conversationId,
        entryId: schema.usageEvent.entryId,
      })
      .from(schema.usageEvent)
      .where(
        and(
          inArray(schema.usageEvent.conversationId, ids),
          eq(schema.usageEvent.kind, 'response')
        )
      )
      .orderBy(asc(schema.usageEvent.entryId)),
  }).toEqual({
    branch: [
      [id, 'lab.message', undefined],
      [id, 'pi.system', undefined],
      [retried, 'pi.assistant', 'anthropic/claude-haiku-5.5'],
    ],
    forks: [[fork], [fork]],
    history: [
      { conversationId: id, entryId: message!.id },
      { conversationId: id, entryId: reply!.id },
      { conversationId: retried, entryId: answer },
    ],
    library: [{ conversationId: id, entryId: message!.id }],
    original,
    row: [
      {
        ownerId: (await conversationOwner(id)) ?? '',
        parentEntryId: system!.id,
        parentId: id,
        projectId: created.project.id,
        title: 'foo',
      },
    ],
    usage: [
      { conversationId: id, entryId: reply!.id },
      { conversationId: retried, entryId: answer },
    ],
  });
});

test('a fork copies a chat up to an answer and waits for a message', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const original = await entries(headers, id);

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'bar',
  });

  await idle(id);

  const forked = await branch(headers, id, {
    entryId: original.at(-1)!.id,
    kind: 'fork',
  });

  await pretendRunning(id);

  expect({
    busy: await call(headers, 'POST', `/conversations/${id}/branches`, {
      kind: 'fork',
    }),
    entries: await entries(headers, forked),
    listed: (
      await call(headers, 'GET', '/conversations')
    ).body.conversations.map((row: { id: number; unread: boolean }) => [
      row.id,
      row.unread,
    ]),
  }).toEqual({
    busy: {
      body: {
        error: 'Lab is still answering. Fork this chat when it’s done.',
      },
      status: 409,
    },
    entries: original,
    listed: [
      [forked, false],
      [id, true],
    ],
  });
});

test('an edited message is resent with its attachments in a branch', async () => {
  onTestFinished(() => {
    setSystemTime();
  });

  setSystemTime(new Date('2030-01-01T12:00:00Z'));

  const headers = await signIn();

  const id = await chat(headers, {
    content: 'foo',
    model: { id: 'anthropic/claude-haiku-5.5', provider: 'vercel-ai-gateway' },
  });

  const file = { name: 'foo.txt', text: 'bar', type: 'file' };

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    attachments: [
      { data: 'Zm9v', mimeType: 'image/png', name: 'foo.png', type: 'image' },
      file,
    ],
    content: 'baz',
  });

  await idle(id);

  const original = await entries(headers, id);

  const seen: Message[] = [];

  script(({ messages: sent }) => {
    seen.push(...sent);

    return fauxAssistantMessage('foo');
  });

  const edited = await branch(headers, id, {
    content: 'qux',
    entryId: original.findLast(({ kind }) => kind === 'lab.message')!.id,
    kind: 'edit',
  });

  const items = await entries(headers, edited);

  const image = await raw(
    headers,
    `/conversations/${edited}/entries/${items.findLast(({ kind }) => kind === 'lab.message')!.id}/images/0`
  );

  expect({
    branch: messages(items),
    image: await image.text(),
    original: await entries(headers, id),
    seen: seen.findLast(({ role }) => role === 'user')?.content,
  }).toEqual({
    branch: [
      [id, { files: [], text: 'foo' }, 'foo'],
      [
        edited,
        {
          files: [
            { name: 'foo.png', type: 'image' },
            { name: 'foo.txt', type: 'file' },
          ],
          text: 'qux',
        },
        [
          { text: 'qux', type: 'text' },
          { data: '', mimeType: 'image/png', type: 'image' },
        ],
      ],
    ],
    image: 'foo',
    original,
    seen: [
      {
        text: '<sent>Tuesday, January 1, 2030 at 12:00 PM</sent>',
        type: 'text',
      },
      { text: 'qux\n\n<file name="foo.txt">\nbar\n</file>', type: 'text' },
      { data: 'Zm9v', mimeType: 'image/png', type: 'image' },
    ],
  });
});

test('an edited first message starts a branch with the current model', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const model = {
    modelId: 'anthropic/claude-haiku-5.5',
    provider: 'vercel-ai-gateway',
  };

  await call(headers, 'PUT', `/conversations/${id}/model`, {
    id: model.modelId,
    provider: model.provider,
  });

  await call(headers, 'PATCH', `/conversations/${id}`, { computer: 'mac' });

  const [first] = await entries(headers, id);

  const edited = await branch(headers, id, {
    content: 'bar',
    entryId: first!.id,
    kind: 'edit',
  });

  const fork = { after: null, chats: [id, edited] };

  expect({
    agent: (await harness().snapshot(AgentDoc, edited, BACKGROUND_CONTEXT))
      ?.model,
    branch: messages(await entries(headers, edited)),
    computer: (await call(headers, 'GET', `/conversations/${edited}`)).body
      .computer,
    forks: [await forks(headers, id), await forks(headers, edited)],
    titles: (
      await call(headers, 'GET', '/conversations')
    ).body.conversations.map(
      ({ id: listed, title }: { id: number; title: string }) => [listed, title]
    ),
  }).toEqual({
    agent: model,
    branch: [[edited, { files: [], text: 'bar' }, 'bar']],
    computer: 'mac',
    forks: [[fork], [fork]],
    titles: [
      [edited, 'foo'],
      [id, 'foo'],
    ],
  });
});

test('a version made with another model is retried with that model', async () => {
  const headers = await signIn();

  const answer = async (id: number) => (await entries(headers, id)).at(-1)!;

  const id = await create(headers);

  const second = await branch(headers, id, {
    entryId: (await answer(id)).id,
    kind: 'retry',
    model: { id: 'anthropic/claude-haiku-5.5', provider: 'vercel-ai-gateway' },
  });

  const third = await branch(headers, second, {
    entryId: (await answer(second)).id,
    kind: 'retry',
  });

  expect((await answer(third)).model?.[0]?.model).toBe(
    'anthropic/claude-haiku-5.5'
  );
});

test('a retry keeps the thinking level of the chat, also when none is chosen', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const original = await harness().conversation(id, BACKGROUND_CONTEXT);

  const retried = async () => {
    const version = await branch(headers, id, {
      entryId: (await entries(headers, id)).at(-1)!.id,
      kind: 'retry',
    });

    const agent = await harness().snapshot(
      AgentDoc,
      version,
      BACKGROUND_CONTEXT
    );

    return agent?.thinkingLevel;
  };

  const unchosen = await retried();

  await original!.configure({ thinkingLevel: 'high' }, BACKGROUND_CONTEXT);

  expect([unchosen, await retried()]).toEqual([undefined, 'high']);
});

test('branches are refused like messages', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const [message, , reply] = await entries(headers, id);

  async function refused(
    as: Headers,
    body: object,
    status: number,
    error: string
  ) {
    expect(
      await call(as, 'POST', `/conversations/${id}/branches`, body)
    ).toEqual({ body: { error }, status });
  }

  await refused(
    headers,
    { entryId: message!.id, kind: 'retry' },
    404,
    'Message not found'
  );
  await refused(
    headers,
    { content: 'foo', entryId: reply!.id, kind: 'edit' },
    404,
    'Message not found'
  );
  await refused(
    headers,
    { content: ' ', entryId: message!.id, kind: 'edit' },
    400,
    'A message needs text'
  );
  await refused(
    headers,
    {
      entryId: reply!.id,
      kind: 'retry',
      model: { id: 'foo', provider: 'bar' },
    },
    400,
    'This model isn’t available. Choose another one.'
  );
  await refused(
    await signIn(),
    { entryId: reply!.id, kind: 'retry' },
    404,
    'Conversation not found'
  );

  await spent(id);

  env.LAB_MONTHLY_LIMIT = 1;

  await refused(
    headers,
    { entryId: reply!.id, kind: 'retry' },
    402,
    'You’ve used this month’s $1.00 limit. Ask the admin to raise it.'
  );

  expect(
    (await call(headers, 'GET', '/conversations')).body.conversations.map(
      ({ id: listed }: { id: number }) => listed
    )
  ).toEqual([id]);
});

test('what a branch shows stays findable until the last branch is trashed', async () => {
  const headers = await signIn();

  const app = { content: 'foo', id: 'foo' };

  script(
    toolCall('artifact_create', { ...app, title: 'one' }),
    fauxAssistantMessage('foo')
  );

  const original = await chat(headers, {
    attachments: [{ name: 'bar.txt', text: 'foo', type: 'file' }],
    content: 'bar',
  });

  script(
    toolCall('artifact_update', { ...app, title: 'two' }),
    fauxAssistantMessage('foo')
  );

  await call(headers, 'POST', `/conversations/${original}/messages`, {
    content: 'baz',
  });

  await idle(original);

  const items = await entries(headers, original);

  const edited = await branch(headers, original, {
    content: 'qux',
    entryId: items.findLast(({ kind }) => kind === 'lab.message')!.id,
    kind: 'edit',
  });

  const late = await branch(headers, original, {
    entryId: items.at(-1)!.id,
    kind: 'retry',
  });

  const retried = await branch(headers, edited, {
    entryId: (await entries(headers, edited)).at(-1)!.id,
    kind: 'retry',
  });

  const trash = async (id: ConversationId) => {
    await call(headers, 'DELETE', `/conversations/${id}`);

    const [apps, files, ...searches] = await Promise.all(
      [
        '/library/apps',
        '/library',
        '/search?q=bar',
        '/search?q=baz',
        '/search?q=qux',
      ].map((path) => call(headers, 'GET', path))
    );

    return {
      apps: apps!.body.apps.map(
        ({
          conversationId,
          title,
        }: {
          conversationId: number;
          title: string;
        }) => [conversationId, title]
      ),
      files: files!.body.items.map(
        ({ conversation }: { conversation: { id: number } }) => conversation.id
      ),
      searches: searches.map(({ body }) => [
        body.chats.map((found: { id: number }) => found.id),
        body.files.length,
      ]),
    };
  };

  expect([
    await trash(original),
    await trash(late),
    await trash(edited),
    await trash(retried),
  ]).toEqual([
    {
      apps: [[original, 'two']],
      files: [retried],
      searches: [
        [[retried], 1],
        [[late], 0],
        [[edited], 0],
      ],
    },
    {
      apps: [[original, 'two']],
      files: [retried],
      searches: [
        [[retried], 1],
        [[], 0],
        [[edited], 0],
      ],
    },
    {
      apps: [[original, 'two']],
      files: [retried],
      searches: [
        [[retried], 1],
        [[], 0],
        [[retried], 0],
      ],
    },
    {
      apps: [[original, 'two']],
      files: [],
      searches: [
        [[], 0],
        [[], 0],
        [[], 0],
      ],
    },
  ]);
});

test('a chat whose model sent a broken app can still be retried', async () => {
  const headers = await signIn();

  script(
    toolCall('artifact_create', JSON.parse('null')),
    fauxAssistantMessage('foo'),
    fauxAssistantMessage('baz')
  );

  const id = await chat(headers, { content: 'bar' });

  const retried = await branch(headers, id, {
    entryId: (await entries(headers, id)).at(-1)!.id,
    kind: 'retry',
  });

  expect((await entries(headers, retried)).at(-1)?.model?.[0]?.content).toEqual(
    [{ text: 'baz', type: 'text' }]
  );
});

test('a branch asked for twice with the same request is made once', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const request = {
    entryId: (await entries(headers, id)).at(-1)!.id,
    kind: 'retry',
    requestId: crypto.randomUUID(),
  };

  const first = await branch(headers, id, request);

  expect(await branch(headers, id, request)).toBe(first);
});

test('a branch can’t start from messages that are deleted forever', async () => {
  const { headers, id: ownerId } = await person();

  const id = await create(headers);

  const source = await harness().conversation(
    toConversationId(id),
    BACKGROUND_CONTEXT
  );

  await call(headers, 'DELETE', `/conversations/${id}`);
  await call(headers, 'DELETE', `/trash/conversation/${id}`);

  expect(
    await branchChat(ownerId, source!, undefined, { kind: 'fork' }).catch(
      String
    )
  ).toBe('Error: Conversation not found');
});

test('a branch that fails leaves nothing of a chat deleted forever meanwhile', async () => {
  const { headers, id: ownerId } = await person();

  const { body } = await upload(headers);

  const id = await chat(headers, {
    attachments: [
      { name: 'foo', text: 'foo', type: 'file', uploadId: body.id },
    ],
    content: 'foo',
  });

  const source = await harness().conversation(id, BACKGROUND_CONTEXT);

  const entryId = (await entries(headers, id)).at(-1)!.id;

  const conversation = await source!.fork(
    entryId,
    { ownership: { kind: 'ownerless' } },
    BACKGROUND_CONTEXT
  );

  const failed = await startChat(
    ownerId,
    conversation,
    {
      relation: { kind: 'fork', parentEntryId: entryId, parentId: id },
      workspaceId: FIRST_WORKSPACE,
    },
    async () => {
      await call(headers, 'DELETE', `/conversations/${id}`);
      await call(headers, 'DELETE', `/trash/conversation/${id}`);

      throw new Error('foo');
    }
  ).catch(String);

  expect({
    chats: await db
      .select({ id: schema.conversation.id })
      .from(schema.conversation)
      .where(eq(schema.conversation.ownerId, ownerId)),
    failed,
    uploads: await db.$count(schema.upload, eq(schema.upload.ownerId, ownerId)),
  }).toEqual({ chats: [], failed: 'Error: foo', uploads: 0 });
});

test('a branch cut off once its message is sent isn’t made again', async () => {
  const { headers, id: ownerId } = await person();

  const id = await create(headers);

  const items = await entries(headers, id);

  const answered = items.at(-1)!.id;

  const asked = items.find(({ kind }) => kind === 'lab.message')!.id;

  const source = await harness().conversation(
    toConversationId(id),
    BACKGROUND_CONTEXT
  );

  const again = async (body: object) => {
    const request = branchSchema.parse(body);

    const requestId = crypto.randomUUID();

    const first = await branchChat(ownerId, source!, undefined, {
      ...request,
      requestId,
    });

    return (await branch(headers, id, { ...body, requestId })) === first;
  };

  expect([
    await again({ kind: 'fork' }),
    await again({ content: 'foo', entryId: asked, kind: 'edit' }),
    await again({ entryId: answered, kind: 'retry' }),
    await again({ content: 'foo', entryId: answered, kind: 'side' }),
  ]).toEqual([true, true, true, true]);
});

function savedIn(id: number) {
  return `/conversations/${id}/artifacts/bar/state?key=foo`;
}

test('a branch cut off before its last step is made again', async () => {
  const { headers, id: ownerId } = await person();

  script(
    toolCall('artifact_create', { content: 'foo', id: 'bar', title: 'Bar' }),
    fauxAssistantMessage('baz')
  );

  const id = await chat(headers, { content: 'foo' });

  await call(headers, 'PUT', savedIn(id), { value: '1' });

  const again = async (from: number, body: object) => {
    const source = await harness().conversation(
      toConversationId(from),
      BACKGROUND_CONTEXT
    );

    const request = {
      ...branchSchema.parse(body),
      requestId: crypto.randomUUID(),
    };

    const { promise: cut, resolve } = Promise.withResolvers<void>();

    const read = harness().snapshot.bind(harness());

    const hang = (doc: unknown, key: never, context: never) => {
      if (doc !== ArtifactsDoc || key === from) {
        return read(doc as never, key, context);
      }

      resolve();

      return new Promise(() => undefined);
    };

    const snapshot = spyOn(harness(), 'snapshot').mockImplementation(
      hang as typeof read
    );

    void branchChat(ownerId, source!, undefined, request);

    await cut;

    snapshot.mockRestore();

    return branch(headers, from, { ...body, requestId: request.requestId });
  };

  const fork = await again(id, { kind: 'fork' });

  await call(headers, 'POST', `/conversations/${fork}/messages`, {
    content: 'bar',
  });

  await idle(fork);

  const [asked] = (await entries(headers, fork)).filter(
    ({ conversationId, kind }) =>
      conversationId === fork && kind === 'lab.message'
  );

  const edited = await again(fork, {
    content: 'qux',
    entryId: asked!.id,
    kind: 'edit',
  });

  expect({
    edited: messages(await entries(headers, edited)).map(
      ([, , content]) => content
    ),
    saved: (await call(headers, 'GET', savedIn(fork))).body,
  }).toEqual({ edited: ['foo', 'qux'], saved: { value: '1' } });
});
