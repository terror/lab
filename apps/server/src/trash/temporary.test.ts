import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import {
  branch,
  call,
  chat,
  entries,
  raw,
  settle,
  toolOutputs,
  upload,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { db } from '../core/db';
import { toConversationId } from '../core/ids';
import { readLibrary } from '../library/service';
import { purgeTemporary } from './temporary';

const HOUR_MS = 3_600_000;

async function temporaryChat(headers: Headers, body: object = {}) {
  const id = await chat(headers, { content: 'foo', temporary: true, ...body });

  await settle(toConversationId(id));

  return id;
}

async function status(headers: Headers, id: number) {
  return (await call(headers, 'GET', `/conversations/${id}`)).status;
}

test('a temporary chat opens by its address and shows up nowhere else', async () => {
  const headers = await signIn();

  const { body: uploaded } = await upload(headers);

  const id = await temporaryChat(headers, {
    attachments: [
      { name: 'foo.pdf', text: 'foo', type: 'file', uploadId: uploaded.id },
    ],
  });

  const [item] = await db
    .select()
    .from(schema.libraryItem)
    .where(eq(schema.libraryItem.conversationId, toConversationId(id)));

  const read = async (path: string) => (await call(headers, 'GET', path)).body;

  const { conversations } = await read('/conversations');
  const { chats, messages, runs, waiting } = await read(
    '/conversations/unread'
  );
  const search = await read('/search?q=foo');
  const usage = await read('/usage?days=7');

  const exported = await read('/profile/export');

  const caches = await Promise.all(
    [
      `/conversations/${id}`,
      `/library/${item?.id}`,
      `/uploads/${uploaded.id}`,
    ].map(async (path) =>
      (await raw(headers, path)).headers.get('cache-control')
    )
  );

  const { temporary, title } = await read(`/conversations/${id}`);

  expect({
    caches,
    conversations,
    exported: [exported.chats, exported.library, exported.uploads],
    library: (await read('/library')).items,
    responses: usage.summary.responses,
    search: [search.chats, search.files],
    temporary,
    title,
    trash: (await read('/trash')).items,
    unread: [chats, messages, runs, waiting],
    usage: usage.conversations,
  }).toEqual({
    caches: ['no-store', 'no-store', 'no-store'],
    conversations: [],
    exported: [[], [], []],
    library: [],
    responses: 1,
    search: [[], []],
    temporary: true,
    title: null,
    trash: [],
    unread: [[], [], [], []],
    usage: [],
  });
});

test('a temporary chat can’t be kept, shared or branched off', async () => {
  const headers = await signIn();

  const id = await temporaryChat(headers);

  const answerId = (await entries(headers, id)).at(-1)?.id;

  const refused = await Promise.all([
    call(headers, 'PATCH', `/conversations/${id}`, { pinned: true }),
    call(headers, 'POST', `/conversations/${id}/branches`, { kind: 'fork' }),
    call(headers, 'POST', `/conversations/${id}/branches`, {
      content: 'bar',
      entryId: answerId,
      kind: 'side',
    }),
    call(headers, 'POST', '/conversations', {
      content: 'foo',
      projectId: 1,
      temporary: true,
    }),
  ]);

  expect(refused.map((response) => response.status)).toEqual([
    409, 409, 409, 400,
  ]);
});

test('memory stays out of a temporary chat, also once a message is edited', async () => {
  const headers = await signIn();

  const id = await temporaryChat(headers);

  const [asked] = await entries(headers, id);

  script(toolCall('remember', { text: 'foo' }), fauxAssistantMessage('bar'));

  const edited = await branch(headers, id, {
    content: 'bar',
    entryId: asked?.id,
    kind: 'edit',
  });

  await settle(toConversationId(edited));

  const { body } = await call(headers, 'GET', `/conversations/${edited}`);

  expect({
    memories: (await call(headers, 'GET', '/memory')).body.memories,
    outputs: await toolOutputs(headers, edited),
    temporary: body.temporary,
  }).toEqual({
    memories: [],
    outputs: ['<harness>\n[error] Tool remember is not available\n</harness>'],
    temporary: true,
  });

  await call(headers, 'DELETE', `/conversations/${edited}`);

  expect([await status(headers, id), await status(headers, edited)]).toEqual([
    404, 404,
  ]);
});

test('files of other chats stay out of a temporary chat', async () => {
  const headers = await signIn();

  const attachments = [{ name: 'foo.txt', text: 'foo', type: 'file' }];

  await chat(headers, { attachments, content: 'foo' });

  const id = toConversationId(await temporaryChat(headers, { attachments }));

  const { items } = (await call(headers, 'GET', '/library')).body;

  const [own] = await db
    .select({ id: schema.libraryItem.id })
    .from(schema.libraryItem)
    .where(eq(schema.libraryItem.conversationId, id));

  expect([
    await readLibrary(id, items[0].id),
    await readLibrary(id, Number(own?.id)),
  ]).toEqual([undefined, { kind: 'file', name: 'foo.txt', text: 'foo' }]);
});

test('every version is deleted, also once the first one is erased', async () => {
  const headers = await signIn();

  const first = await temporaryChat(headers);

  const edit = async (id: number) => {
    const [asked] = await entries(headers, id);

    const edited = await branch(headers, id, {
      content: 'bar',
      entryId: asked?.id,
      kind: 'edit',
    });

    await settle(toConversationId(edited));

    return edited;
  };

  const second = await edit(first);
  const third = await edit(second);

  await db
    .update(schema.conversation)
    .set({ lastMessageAt: new Date(0) })
    .where(eq(schema.conversation.id, toConversationId(first)));

  await purgeTemporary(new Date());

  const before = await status(headers, second);

  await call(headers, 'DELETE', `/conversations/${third}`);

  expect([before, await status(headers, second)]).toEqual([200, 404]);
});

test('temporary chats are erased a day after their last message', async () => {
  const headers = await signIn();

  const [id, kept] = [
    await temporaryChat(headers),
    await chat(headers, { content: 'foo' }),
  ];

  await settle();

  const left = () =>
    db.$count(
      schema.messageText,
      eq(schema.messageText.conversationId, toConversationId(id))
    );

  await purgeTemporary(new Date(Date.now() + 23 * HOUR_MS));

  const before = [await status(headers, id), await left()];

  await purgeTemporary(new Date(Date.now() + 25 * HOUR_MS));

  expect({
    after: [await status(headers, id), await left()],
    before,
    kept: await status(headers, kept),
  }).toEqual({ after: [404, 0], before: [200, 2], kept: 200 });
});
