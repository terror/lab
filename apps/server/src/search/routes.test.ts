import { schema } from '@lab/db';
import { MESSAGE_KIND } from '@lab/protocol/schemas';
import { expect, test } from 'bun:test';
import { and, eq } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import { call, chat, create, entries, settle } from '../../test/client';
import { db } from '../core/db';
import { toConversationId, toEntryId } from '../core/ids';
import { conversationOwner } from '../core/records';
import { FIRST_WORKSPACE } from '../core/workspaces';

test('workspace search finds chats, projects, and scheduled tasks', async () => {
  const headers = await signIn();

  const titled = await chat(headers, { content: 'foo' });

  await call(headers, 'PATCH', `/conversations/${titled}`, {
    title: 'Lisbon foo',
  });

  const mentioned = await chat(headers, { content: 'bar lisbon - baz' });

  const { body } = await call(headers, 'POST', '/projects', {
    name: 'Lisbon qux',
  });

  await call(headers, 'PATCH', `/conversations/${titled}`, {
    projectId: body.project.id,
  });

  await db
    .update(schema.conversation)
    .set({ aside: true, projectId: body.project.id, sharedAt: new Date() })
    .where(eq(schema.conversation.id, toConversationId(mentioned)));

  await db.insert(schema.scheduledTask).values({
    cron: '0 8 * * 5',
    description: 'Fridays',
    ownerId: (await conversationOwner(titled)) ?? '',
    prompt: 'foo',
    timezone: 'UTC',
    title: 'Lisbon weather',
    workspaceId: FIRST_WORKSPACE,
  });

  await settle();

  const { body: results } = await call(headers, 'GET', '/search?q=lisbon');

  expect({
    chats: results.chats.map(
      ({
        id,
        readable,
        snippet,
      }: {
        id: number;
        readable: boolean;
        snippet: unknown;
      }) => [id, readable, snippet]
    ),
    files: results.files,
    projects: results.projects,
    schedules: results.schedules.map(({ title }: { title: string }) => title),
  }).toEqual({
    chats: [
      [titled, true, null],
      [
        mentioned,
        false,
        [
          { match: false, text: 'bar ' },
          { match: true, text: 'lisbon' },
          { match: false, text: ' - baz' },
        ],
      ],
    ],
    files: [],
    projects: [{ chats: 1, id: body.project.id, name: 'Lisbon qux' }],
    schedules: ['Lisbon weather'],
  });
});

test('a search result shows the words of a link it cuts', async () => {
  const headers = await signIn();

  await chat(headers, {
    content: `[${'bar '.repeat(30)}foo](https://baz.test) qux`,
  });

  await settle();

  const { body } = await call(headers, 'GET', '/search?q=foo');

  expect(
    body.chats.map(({ snippet }: { snippet: { text: string }[] }) =>
      snippet.map(({ text }) => text).join('')
    )
  ).toEqual([`${'bar '.repeat(22)}foo qux`]);
});

test('finding in a chat lists every message that matches and the words to mark', async () => {
  const headers = await signIn();

  const id = await chat(headers, { content: 'foo bar' });

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: '100% bars',
  });

  await settle(id);

  const [first, second] = (await entries(headers, id)).filter(
    ({ kind }) => kind === MESSAGE_KIND
  );

  const matches = async (query: string) =>
    (
      await call(
        headers,
        'GET',
        `/conversations/${id}/matches?q=${encodeURIComponent(query)}`
      )
    ).body;

  const { body: results } = await call(headers, 'GET', '/search?q=foo');

  expect({
    found: await Promise.all(['bar', '0% b', '"', 'qux'].map(matches)),
    opened: results.chats.map(({ entryId }: { entryId: number }) => entryId),
  }).toEqual({
    found: [
      { entries: [first?.id, second?.id], words: ['bar', 'bars'] },
      { entries: [second?.id], words: [] },
      { entries: [], words: [] },
      { entries: [], words: [] },
    ],
    opened: [first?.id],
  });
});

test('finding in a long chat lists every match but takes its words from the first', async () => {
  const headers = await signIn();

  const id = await chat(headers, { content: 'bar' });

  const conversationId = toConversationId(id);

  const ownerId = (await conversationOwner(conversationId)) ?? '';

  await settle(id);

  await db.insert(schema.messageText).values(
    Array.from({ length: 50 }, (_, index) => ({
      conversationId,
      createdAt: new Date(),
      entryId: toEntryId(1_000_000 + index),
      ownerId,
      role: 'user' as const,
      text: index === 49 ? 'bars' : `bar ${'a '.repeat(10_000)} barred`,
    }))
  );

  const { body } = await call(
    headers,
    'GET',
    `/conversations/${id}/matches?q=bar`
  );

  expect([body.entries.length, body.words]).toEqual([51, ['bar']]);
});

test('a long search finds more than a few matches', async () => {
  const headers = await signIn();

  await Promise.all(
    Array.from({ length: 9 }, () =>
      call(headers, 'POST', '/projects', { name: 'foo' })
    )
  );

  const query = encodeURIComponent(Array(51).fill('foo').join(' '));

  const [search, ...library] = await Promise.all(
    [
      `/search?q=${query}`,
      `/library?search=${query}`,
      `/library/apps?search=${query}`,
    ].map((path) => call(headers, 'GET', path))
  );

  expect([search?.body.projects?.length, library]).toEqual([
    9,
    [
      { body: { items: [], next: null }, status: 200 },
      { body: { apps: [] }, status: 200 },
    ],
  ]);
});

test('search and export wait for a new title', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const { requests } = await db.transaction(async (tx) => {
    await tx
      .select({ id: schema.conversation.id })
      .from(schema.conversation)
      .where(eq(schema.conversation.id, id))
      .for('update');

    await call(headers, 'PATCH', `/conversations/${id}`, { title: 'bar' });

    const started = Promise.all([
      call(headers, 'GET', '/search?q=bar'),
      call(headers, 'GET', '/profile/export'),
    ]);

    await Bun.sleep(200);

    return { requests: started };
  });

  expect(
    (await requests).map(({ body }) =>
      body.chats.map((item: { id: number; title: string }) => [
        item.id,
        item.title,
      ])
    )
  ).toEqual([[[id, 'bar']], [[id, 'bar']]]);
});

test('message matches report when they were sent in any server timezone', async () => {
  const zone = process.env.TZ;

  process.env.TZ = 'America/New_York';

  try {
    const headers = await signIn();

    const id = await chat(headers, { content: 'foo qux' });

    const [message] = await db
      .select({ createdAt: schema.messageText.createdAt })
      .from(schema.messageText)
      .where(
        and(
          eq(schema.messageText.conversationId, id),
          eq(schema.messageText.role, 'user')
        )
      );

    const { body } = await call(headers, 'GET', '/search?q=qux');

    expect(
      body.chats.map(
        ({ id: chatId, updatedAt }: { id: number; updatedAt: string }) => [
          chatId,
          updatedAt,
        ]
      )
    ).toEqual([[id, message?.createdAt.toISOString()]]);
  } finally {
    if (zone === undefined) {
      delete process.env.TZ;
    } else {
      process.env.TZ = zone;
    }
  }
});

test('searches ignore null characters', async () => {
  const headers = await signIn();

  const id = await chat(headers, { content: 'foo' });

  await call(headers, 'PATCH', `/conversations/${id}`, { title: 'bar' });

  await settle();

  const found = await Promise.all(
    ['/library?search=b%00ar', '/search?q=b%00ar'].map((path) =>
      call(headers, 'GET', path)
    )
  );

  expect(
    found.map(({ body, status }) => ({
      ids: (body.chats ?? body.items)?.map((item: { id: number }) => item.id),
      status,
    }))
  ).toEqual([
    { ids: [], status: 200 },
    { ids: [id], status: 200 },
  ]);
});

test('message search matches quoted phrases and ignores a leading dash', async () => {
  const headers = await signIn();

  const id = await chat(headers, { content: 'bar baz' });

  await chat(headers, { content: 'baz bar' });

  await settle();

  const search = async (query: string) =>
    (
      await call(headers, 'GET', `/search?q=${encodeURIComponent(query)}`)
    ).body.chats.map((item: { id: number }) => item.id);

  expect([await search('"bar baz"'), await search('-qux')]).toEqual([[id], []]);
});

test('searching for a symbol finds only what has it', async () => {
  const headers = await signIn();

  const plain = await chat(headers, { content: 'foo' });

  await call(headers, 'POST', '/projects', { name: 'foo' });

  await db.insert(schema.scheduledTask).values({
    cron: '0 8 * * 5',
    description: 'foo',
    ownerId: (await conversationOwner(plain)) ?? '',
    prompt: 'foo',
    timezone: 'UTC',
    title: 'foo',
    workspaceId: FIRST_WORKSPACE,
  });

  const id = await chat(headers, { content: 'foo' });

  await call(headers, 'PATCH', `/conversations/${id}`, { title: '🎉 bar' });

  await settle();

  const { body } = await call(
    headers,
    'GET',
    `/search?q=${encodeURIComponent('🎉')}`
  );

  expect({
    ...body,
    chats: body.chats.map((item: { id: number }) => item.id),
  }).toEqual({ apps: [], chats: [id], files: [], projects: [], schedules: [] });
});
