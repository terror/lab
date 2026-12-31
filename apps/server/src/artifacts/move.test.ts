import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { MESSAGE_KIND } from '@lab/protocol/schemas';
import { expect, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import {
  artifactChat,
  branch,
  call,
  chat,
  entries,
  raw,
  settle,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { type Person, blocked, person, say, status } from '../../test/people';
import { db } from '../core/db';
import { env } from '../env';
import { models } from '../models/models';
import { appPipeline } from './apps';

async function library({ headers }: Person) {
  const { body } = await call(headers, 'GET', '/library/apps');

  return body.apps.map(
    ({ chat: open, conversationId, guest }: Record<string, unknown>) => [
      conversationId,
      open,
      guest,
    ]
  );
}

async function pictures(
  { headers }: Person,
  id: number,
  artifactId = 'bar'
): Promise<string[]> {
  const app = `/conversations/${id}/artifacts/${artifactId}`;

  const { body } = await call(headers, 'GET', app);

  return Promise.all(
    body.content
      .split(' ')
      .map(async (image: string) =>
        (
          await raw(headers, `${app}/images/${image.replace('lab-image:', '')}`)
        ).text()
      )
  );
}

async function purge({ headers }: Person, id: number) {
  await call(headers, 'DELETE', `/conversations/${id}`);

  return status(headers, 'DELETE', `/trash/conversation/${id}`);
}

test('an app keeps its pictures when its project is deleted forever', async () => {
  const owner = await person();

  const { body } = await call(owner.headers, 'POST', '/projects', {
    name: 'foo',
  });

  const from = await chat(owner.headers, {
    attachments: [
      { data: 'Zm9v', mimeType: 'image/png', name: 'foo', type: 'image' },
    ],
    content: 'foo',
    model: { id: 'anthropic/claude-haiku-5.5', provider: 'vercel-ai-gateway' },
    projectId: body.project.id,
  });

  const [{ id: image }] = (await call(owner.headers, 'GET', '/library')).body
    .items;

  script(
    toolCall('artifact_create', {
      content: `lab-image:${image}`,
      id: 'bar',
      title: 'Bar',
    }),
    fauxAssistantMessage('qux')
  );

  await say(owner, from, 'foo');
  await settle(from);

  await branch(owner.headers, from, { kind: 'fork' });

  await call(owner.headers, 'DELETE', `/projects/${body.project.id}`);
  await call(owner.headers, 'DELETE', `/trash/project/${body.project.id}`);

  await settle();

  const [[to]] = await library(owner);

  expect(await pictures(owner, to)).toEqual(['foo']);
});

test('an app keeps its pictures once the last fork of its chat is deleted forever', async () => {
  const owner = await person();

  const model = {
    id: 'anthropic/claude-haiku-5.5',
    provider: 'vercel-ai-gateway',
  };

  const picture = (name: string) => ({
    attachments: [
      { data: btoa(name), mimeType: 'image/png', name, type: 'image' },
    ],
    content: 'foo',
    model,
  });

  const from = await chat(owner.headers, picture('foo'));

  const fork = await branch(owner.headers, from, { kind: 'fork' });

  const { content, ...second } = picture('bar');

  await say(owner, from, content, second);
  await settle(from);

  const { body } = await call(owner.headers, 'GET', '/library');

  script(
    toolCall('artifact_create', {
      content: body.items
        .map(({ id }: { id: number }) => `lab-image:${id}`)
        .join(' '),
      id: 'bar',
      title: 'Bar',
    }),
    fauxAssistantMessage('qux')
  );

  await say(owner, from, 'foo');
  await settle(from);

  env.LAB_STORAGE_LIMIT = 0.000_001;

  const purged = await purge(owner, from);

  await appPipeline.catchUp(from);

  const names = await db
    .select({ title: schema.app.title })
    .from(schema.app)
    .where(eq(schema.app.conversationId, from));

  await purge(owner, fork);
  await settle();

  const [[to]] = await library(owner);

  expect({ names, purged, shown: await pictures(owner, to) }).toEqual({
    names: [{ title: '' }],
    purged: 200,
    shown: ['bar', 'foo'],
  });
});

test('a branch of a moved app’s chat keeps its pictures', async () => {
  const owner = await person();

  const from = await chat(owner.headers, {
    attachments: [
      { data: 'Zm9v', mimeType: 'image/png', name: 'foo', type: 'image' },
    ],
    content: 'foo',
    model: { id: 'anthropic/claude-haiku-5.5', provider: 'vercel-ai-gateway' },
  });

  const [{ id: image }] = (await call(owner.headers, 'GET', '/library')).body
    .items;

  const content = `lab-image:${image}`;

  script(
    toolCall('artifact_create', { content, id: 'bar', title: 'Bar' }),
    toolCall('artifact_update', { content: 'foo', id: 'bar' }),
    fauxAssistantMessage('qux')
  );

  await say(owner, from, 'foo');
  await settle(from);

  await purge(owner, from);

  const [[to]] = await library(owner);

  const asked = (await entries(owner.headers, to)).find(
    ({ kind }) => kind === MESSAGE_KIND
  );

  const edited = await branch(owner.headers, to, {
    content: 'foo',
    entryId: asked!.id,
    kind: 'edit',
  });

  await settle();

  await call(owner.headers, 'DELETE', `/conversations/${to}/artifacts/bar`);
  await purge(owner, to);

  expect(await pictures(owner, edited)).toEqual(['foo']);
});

test('every app of a shared chat keeps its picture when the chat is deleted forever', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const from = await chat(owner.headers, {
    attachments: [
      { data: 'Zm9v', mimeType: 'image/png', name: 'foo', type: 'image' },
    ],
    content: 'foo',
    model: { id: 'anthropic/claude-haiku-5.5', provider: 'vercel-ai-gateway' },
    people: [member.id],
  });

  await settle();

  const [{ createdAt, id: image }] = (
    await call(owner.headers, 'GET', '/library')
  ).body.items;

  const content = `lab-image:${image}`;

  script(
    toolCall('artifact_create', { content, id: 'bar', title: 'Bar' }),
    toolCall('artifact_create', { content, id: 'baz', title: 'Baz' }),
    fauxAssistantMessage('qux')
  );

  await say(owner, from, '@Lab foo');
  await settle(from);

  await purge(owner, from);
  await settle();

  const { body } = await call(owner.headers, 'GET', '/library/apps');

  const moved = new Map<string, number>(
    body.apps.map(
      ({
        artifactId,
        conversationId,
      }: {
        artifactId: string;
        conversationId: number;
      }) => [artifactId, conversationId]
    )
  );

  const [bar, baz] = [moved.get('bar')!, moved.get('baz')!];

  const { items } = (await call(owner.headers, 'GET', '/library')).body;

  const shown = [await pictures(owner, bar), await pictures(owner, baz, 'baz')];

  await call(owner.headers, 'DELETE', `/conversations/${bar}/artifacts/bar`);
  await purge(owner, bar);

  expect({
    dates: items.map((item: { createdAt: string }) => item.createdAt),
    left: await pictures(owner, baz, 'baz'),
    shown,
  }).toEqual({
    dates: [createdAt, createdAt],
    left: ['foo'],
    shown: [['foo'], ['foo']],
  });
});

test('an app moves out of its chat when the chat is deleted forever', async () => {
  const [owner, guest, follower] = await Promise.all([
    person(),
    person(),
    person(),
  ]);

  script(
    toolCall('artifact_create', { content: 'foo', id: 'bar', title: 'Bar' }),
    toolCall('artifact_update', { content: 'baz', id: 'bar' }),
    fauxAssistantMessage('qux')
  );

  const from = await chat(owner.headers, { content: 'foo' });

  await call(owner.headers, 'PUT', `/conversations/${from}/people`, {
    people: [follower.id],
  });

  const old = `/conversations/${from}/artifacts/bar`;

  await call(owner.headers, 'PUT', `${old}/state?key=foo`, { value: '1' });
  await call(owner.headers, 'PUT', `${old}/pin`, { projectId: null });
  await call(owner.headers, 'PUT', `${old}/people`, { people: [guest.id] });

  const seen = async () => ({
    follower: await library(follower),
    guest: await library(guest),
    owner: await library(owner),
  });

  await call(owner.headers, 'DELETE', `/conversations/${from}`);

  const trashed = await seen();

  await call(owner.headers, 'DELETE', `/trash/conversation/${from}`);

  await settle();

  const moved = await seen();

  const [[to]] = moved.owner;

  const app = `/conversations/${to}/artifacts/bar`;

  const { body } = await call(owner.headers, 'GET', `${app}/versions`);

  expect({
    chats: (await call(owner.headers, 'GET', '/conversations')).body
      .conversations,
    content: (await call(guest.headers, 'GET', app)).body.content,
    home: (await call(guest.headers, 'GET', '/conversations/home')).body.apps,
    moved,
    old: await status(owner.headers, 'GET', old),
    pins: (await call(owner.headers, 'GET', '/conversations/pins')).body.pins,
    saved: (await call(follower.headers, 'GET', `${app}/state?key=foo`)).body,
    trashed,
    versions: body.versions.map(({ version }: { version: number }) => version),
  }).toEqual({
    chats: [],
    content: 'baz',
    home: [
      {
        artifactId: 'bar',
        conversationId: to,
        size: null,
        spots: { phone: null, wide: null },
        title: 'Bar',
      },
    ],
    moved: {
      follower: [[to, false, true]],
      guest: [[to, false, true]],
      owner: [[to, true, false]],
    },
    old: 404,
    pins: [
      {
        artifactId: 'bar',
        conversationId: to,
        projectId: null,
        seenVersion: 2,
        title: 'Bar',
        version: 2,
      },
    ],
    saved: { value: '1' },
    trashed: {
      follower: [[from, false, false]],
      guest: [[from, false, true]],
      owner: [[from, false, false]],
    },
    versions: [2, 1],
  });
});

test('an app can’t be shared from a chat it has moved out of', async () => {
  const owner = await person();

  const [first, second, third] = (
    await Promise.all([person(), person(), person()])
  ).toSorted((a, b) => a.id.localeCompare(b.id)) as [Person, Person, Person];

  const id = await artifactChat(owner.headers);

  await settle(id);

  const share = (people: Person[]) =>
    call(owner.headers, 'PUT', `/conversations/${id}/artifacts/bar/people`, {
      people: people.map((member) => member.id),
    });

  await share([first, second, third]);
  await share([first, third]);
  await call(owner.headers, 'DELETE', `/conversations/${id}`);

  expect(
    await blocked(
      (tx) =>
        tx
          .select()
          .from(schema.appMember)
          .where(eq(schema.appMember.userId, first.id))
          .for('update'),
      [
        () => call(owner.headers, 'DELETE', `/trash/conversation/${id}`),
        () => share([first, second]),
      ]
    )
  ).toEqual([200, 404]);
});

test('an app moved out of a chat you read has nothing new', async () => {
  const owner = await person();

  const from = await artifactChat(owner.headers);

  await call(owner.headers, 'POST', `/conversations/${from}/read`);
  await call(owner.headers, 'DELETE', `/conversations/${from}`);
  await call(owner.headers, 'DELETE', `/trash/conversation/${from}`);

  await settle();

  const { body } = await call(owner.headers, 'GET', '/conversations/unread');

  expect(body).toEqual({
    asides: [],
    chats: [],
    messages: [],
    runs: [],
    waiting: [],
  });
});

test('a chat with an app can be deleted forever with no provider', async () => {
  const owner = await person();

  const from = await artifactChat(owner.headers);

  await call(owner.headers, 'DELETE', `/conversations/${from}`);

  spyOn(models, 'getAvailable').mockResolvedValue([]);

  const purged = await call(
    owner.headers,
    'DELETE',
    `/trash/conversation/${from}`
  );

  await settle();

  expect({ apps: await library(owner), purged }).toEqual({
    apps: [[expect.any(Number), true, false]],
    purged: { body: { chats: [from] }, status: 200 },
  });
});
