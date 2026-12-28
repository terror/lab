import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { userDocs } from '@lab/harness';
import { expect, spyOn, test } from 'bun:test';
import { eq, inArray } from 'drizzle-orm';

import { signIn, signInAdmin } from '../../test/auth';
import { artifactChat, call, chat, entries, settle } from '../../test/client';
import { script, toolCall } from '../../test/models';
import app from '../app';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { conversationOwner } from '../core/records';
import * as sandbox from '../sandbox/service';

test('users can export their chats and settings', async () => {
  const headers = await signIn();

  const id = await chat(headers, { content: 'foo' });

  await call(headers, 'PATCH', '/memory', { instructions: 'bar' });

  await settle();

  const response = await app.request('/api/profile/export', { headers });

  const { body } = await call(headers, 'GET', '/profile/export');

  expect({
    chats: body.chats.map(
      (exported: {
        id: number;
        messages: { role: string; text: string }[];
      }) => ({
        id: exported.id,
        messages: exported.messages.map(({ role, text }) => [role, text]),
      })
    ),
    disposition: response.headers.get('content-disposition'),
    instructions: body.memory.instructions,
  }).toEqual({
    chats: [
      {
        id,
        messages: [
          ['user', 'foo'],
          ['assistant', 'foo'],
        ],
      },
    ],
    disposition: 'attachment; filename="lab-export.json"',
    instructions: 'bar',
  });
});

test('exports leave out permanently deleted messages after a branch', async () => {
  const headers = await signIn();

  const id = await chat(headers, { content: 'foo' });

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'bar',
  });

  await settle(id);

  const entryId = (await entries(headers, id)).findLast(
    ({ model }) => model?.[0]?.role === 'user'
  )!.id;

  const { body: branch } = await call(
    headers,
    'POST',
    `/conversations/${id}/branches`,
    { content: 'baz', entryId, kind: 'edit' }
  );

  await settle(branch.id);
  await call(headers, 'DELETE', `/conversations/${id}`);
  await call(headers, 'DELETE', `/trash/conversation/${id}`);

  const { body } = await call(headers, 'GET', '/profile/export');

  expect(
    body.chats.map(({ messages }: { messages: { text: string }[] }) =>
      messages.map(({ text }) => text)
    )
  ).toEqual([
    ['foo', 'foo'],
    ['baz', 'foo'],
  ]);
});

test('users can export their artifacts, files and usage', async () => {
  const headers = await signIn();

  const id = await artifactChat(headers);

  const artifact = `/conversations/${id}/artifacts/bar`;

  await call(headers, 'PUT', `${artifact}/state?key=foo`, { value: 'baz' });
  await call(headers, 'PUT', `${artifact}/pin`, { projectId: null });
  await call(headers, 'PUT', '/usage/budget', { limit: 2 });

  const attached = await chat(headers, {
    attachments: [{ name: 'qux.txt', text: 'quux', type: 'file' }],
    content: 'foo',
  });

  const form = new FormData();

  form.set('picture', new File(['corge'], 'corge.png', { type: 'image/png' }));

  await app.request('/api/profile/picture', {
    body: form,
    headers,
    method: 'PUT',
  });

  await settle();

  const { body } = await call(headers, 'GET', '/profile/export');

  expect({
    library: body.library.map(
      ({
        conversationId,
        kind,
        mimeType,
        name,
        size,
      }: Record<string, unknown>) => ({
        conversationId,
        kind,
        mimeType,
        name,
        size,
      })
    ),
    limit: body.usage.monthlyLimit,
    pins: body.artifacts.pins.map(
      ({ artifactId, conversationId, projectId }: Record<string, unknown>) => ({
        artifactId,
        conversationId,
        projectId,
      })
    ),
    state: body.artifacts.state,
    uploads: body.uploads.map(
      ({ mimeType, size }: Record<string, unknown>) => ({ mimeType, size })
    ),
    usage: body.usage.events
      .map(
        ({ conversationId, kind }: { conversationId: number; kind: string }) =>
          `${conversationId} ${kind}`
      )
      .toSorted(),
  }).toEqual({
    library: [
      {
        conversationId: attached,
        kind: 'file',
        mimeType: 'text/plain',
        name: 'qux.txt',
        size: 4,
      },
    ],
    limit: 2,
    pins: [{ artifactId: 'bar', conversationId: id, projectId: null }],
    state: [
      { artifactId: 'bar', conversationId: id, key: 'foo', value: 'baz' },
    ],
    uploads: [{ mimeType: 'image/png', size: 5 }],
    usage: [
      `${attached} response`,
      `${attached} title`,
      `${id} response`,
      `${id} response`,
      `${id} title`,
    ].toSorted(),
  });
});

test('users can export which shared chats they are in', async () => {
  const [owner, member] = [await signIn(), await signIn()];

  const { id: memberId } = (await call(member, 'GET', '/auth/get-session')).body
    .user;

  const id = await chat(owner, { content: 'foo', people: [memberId] });

  await settle();

  const { body } = await call(member, 'GET', '/profile/export');

  expect(
    body.sharedChats.map(
      ({
        conversationId,
        title,
      }: {
        conversationId: number;
        title: string;
      }) => [conversationId, title]
    )
  ).toEqual([[id, 'foo']]);
});

test('a chat started while its account is deleted is still purged from storage', async () => {
  const headers = await signIn();

  const started: ConversationId[] = [];

  spyOn(sandbox, 'destroyComputer').mockImplementationOnce(async () => {
    started.push(await chat(headers, { content: 'foo' }));
  });

  await call(headers, 'DELETE', '/profile');

  expect(
    await db
      .select({ id: schema.conversationDeletion.id })
      .from(schema.conversationDeletion)
      .where(inArray(schema.conversationDeletion.id, started))
  ).toEqual(started.map((id) => ({ id })));

  expect(started).toHaveLength(1);
});

test('deleting an account removes its data and signs it out', async () => {
  const headers = await signIn();

  const id = await chat(headers, { content: 'foo' });

  const ownerId = (await conversationOwner(id)) ?? '';

  await call(headers, 'PATCH', '/memory', { instructions: 'bar' });

  const deleted = await call(headers, 'DELETE', '/profile');

  expect({
    after: (await call(headers, 'GET', '/conversations')).status,
    deleted,
    deletions: await db
      .select()
      .from(schema.conversationDeletion)
      .where(eq(schema.conversationDeletion.id, id))
      .then((rows) =>
        rows.map(({ id: chatId, ownerId: owner }) => [chatId, owner])
      ),
    memory: await harness().snapshot(
      userDocs.memory,
      ownerId,
      BACKGROUND_CONTEXT
    ),
    users: await db
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(eq(schema.user.id, ownerId)),
  }).toEqual({
    after: 401,
    deleted: { body: null, status: 204 },
    deletions: [[id, null]],
    memory: undefined,
    users: [],
  });
});

test('the admin account cannot be deleted', async () => {
  expect(await call(await signInAdmin(), 'DELETE', '/profile')).toEqual({
    body: { error: 'The admin account can’t be deleted' },
    status: 403,
  });
});

test('chats purged before deleting an account are still purged from storage', async () => {
  const headers = await signIn();

  const id = await chat(headers, { content: 'foo' });

  await call(headers, 'DELETE', `/conversations/${id}`);
  await call(headers, 'DELETE', `/trash/conversation/${id}`);
  await call(headers, 'DELETE', '/profile');

  expect(
    await db
      .select({ id: schema.conversationDeletion.id })
      .from(schema.conversationDeletion)
      .where(eq(schema.conversationDeletion.id, id))
  ).toEqual([{ id }]);
});

async function settings(headers: Headers) {
  return {
    memory: (await call(headers, 'GET', '/memory')).body,
    preferences: (await call(headers, 'GET', '/preferences')).body,
    skills: (await call(headers, 'GET', '/skills')).body,
  };
}

async function timezone(ownerId: string | undefined) {
  return (
    await harness().snapshot(
      userDocs.profile,
      ownerId ?? '',
      BACKGROUND_CONTEXT
    )
  )?.timezone;
}

test('settings and memories belong to the user who made them', async () => {
  const foo = await signIn();
  const bar = await signIn();

  const empty = await settings(bar);

  script(toolCall('remember', { text: 'baz' }), fauxAssistantMessage('qux'));

  const id = await chat(foo, { content: 'foo' });

  await call(foo, 'PATCH', '/memory', { instructions: 'foo' });
  await call(foo, 'PATCH', '/preferences', { theme: 'dark' });
  await call(foo, 'POST', '/skills', {
    description: 'foo',
    instructions: 'bar',
    name: 'baz',
  });
  await call(foo, 'PUT', '/schedules/timezone', { timezone: 'Asia/Tokyo' });

  const [fooId, barId] = await Promise.all([
    conversationOwner(id),
    conversationOwner(await chat(bar, { content: 'bar' })),
  ]);

  expect({
    bar: await settings(bar),
    fooMemories: (await settings(foo)).memory.memories.map(
      ({ text }: { text: string }) => text
    ),
    timezones: [await timezone(fooId), await timezone(barId)],
  }).toEqual({
    bar: empty,
    fooMemories: ['baz'],
    timezones: ['Asia/Tokyo', undefined],
  });
});
