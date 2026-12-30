import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { expect, spyOn, test } from 'bun:test';

import { artifactChat, call, chat, settle } from '../../test/client';
import { script, toolCall } from '../../test/models';
import { type Person, person, status } from '../../test/people';
import { models } from '../models/models';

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
