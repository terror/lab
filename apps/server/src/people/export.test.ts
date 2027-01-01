import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { userDocs } from '@lab/harness';
import { documentTypes } from '@lab/protocol/schemas';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';

import { idOf, signIn } from '../../test/auth';
import {
  artifactChat,
  branch,
  call,
  chat,
  entries,
  settle,
  upload,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { workbook } from '../../test/office';
import { person } from '../../test/people';
import app from '../app';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { conversationOwner } from '../core/records';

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

  await branch(headers, id, { content: 'baz', entryId, kind: 'edit' });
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

test('exports keep trashed projects and apps, and leave out chats deleted forever', async () => {
  const [headers, member] = [await signIn(), await person()];

  const id = await artifactChat(headers);

  await call(headers, 'PUT', `/conversations/${id}/artifacts/bar/pin`, {
    projectId: null,
  });

  const entryId = (await entries(headers, id)).at(-1)!.id;

  await branch(headers, id, { entryId, kind: 'retry' });

  await db
    .update(schema.conversation)
    .set({ sharedAt: new Date() })
    .where(eq(schema.conversation.id, id));

  await db
    .insert(schema.conversationMember)
    .values({ conversationId: id, userId: member.id });

  await call(headers, 'DELETE', `/conversations/${id}`);
  await call(headers, 'DELETE', `/trash/conversation/${id}`);

  const { body: created } = await call(headers, 'POST', '/projects', {
    name: 'baz',
  });

  await call(headers, 'DELETE', `/projects/${created.project.id}`);

  const { body } = await call(headers, 'GET', '/profile/export');

  expect({
    apps: body.artifacts.apps.map(({ title }: { title: string }) => title),
    pins: body.artifacts.pins.length,
    projects: body.projects.map(
      ({ deletedAt, name }: { deletedAt: string | null; name: string }) => [
        name,
        deletedAt !== null,
      ]
    ),
    sharedChats: (await call(member.headers, 'GET', '/profile/export')).body
      .sharedChats,
    titles: body.chats.map(({ title }: { title: string | null }) => title),
  }).toEqual({
    apps: ['Baz'],
    pins: 1,
    projects: [['baz', true]],
    sharedChats: [],
    titles: [null, 'foo', 'Baz'],
  });
});

test('users can export their artifacts, files and usage', async () => {
  const headers = await signIn();

  const id = await artifactChat(headers);

  const artifact = `/conversations/${id}/artifacts/bar`;

  await call(headers, 'PUT', `${artifact}/state?key=foo`, { value: 'baz' });
  await call(headers, 'PUT', `${artifact}/pin`, { projectId: null });
  await call(headers, 'PUT', `${artifact}/home`);

  await call(headers, 'PUT', '/usage/budget', { limit: 2 });

  const spot = { height: 200, width: 300, x: 0, y: 0 };

  await call(headers, 'PATCH', '/conversations/home', {
    apps: [{ artifactId: 'bar', conversationId: id, spot }],
    screen: 'wide',
  });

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
    home: body.artifacts.home.map(({ wide }: Record<string, unknown>) => wide),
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
    home: [spot],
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

test('an exported document says when each version was saved, like every other time', async () => {
  const headers = await signIn();

  const file = await upload(
    headers,
    new File([workbook], 'foo.xlsx', { type: documentTypes.xlsx })
  );

  const uploadId: string = file.body.id;

  const id = await chat(headers, {
    attachments: [{ name: 'foo.xlsx', text: 'foo', type: 'file', uploadId }],
    content: 'foo',
  });

  const form = new FormData();

  form.set('content', new File([workbook, 'bar'], 'foo'));
  form.set('session', randomUUID());
  form.set('uploadId', uploadId);

  await app.request(`/api/conversations/${id}/documents`, {
    body: form,
    headers,
    method: 'POST',
  });

  const { body } = await call(headers, 'GET', '/profile/export');

  const saved: string[] = body.documents[0].versions.map(
    ({ savedAt }: { savedAt: string }) => savedAt
  );

  expect(saved).toEqual(
    saved.map((savedAt) => new Date(savedAt).toISOString())
  );

  expect(saved).toHaveLength(2);
});

test('users can export which shared chats they are in', async () => {
  const [owner, member] = [await signIn(), await signIn()];

  const id = await chat(owner, {
    content: 'foo',
    people: [await idOf(member)],
  });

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

  const other = await chat(bar, { content: 'bar' });

  const [fooId, barId] = await Promise.all([
    conversationOwner(id),
    conversationOwner(other),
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
