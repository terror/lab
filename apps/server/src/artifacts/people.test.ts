import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { expect, test } from 'bun:test';

import {
  artifactChat,
  branch,
  call,
  chat,
  raw,
  settle,
  toolOutputs,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { type Person, blocked, person, status } from '../../test/people';

function setPeople(owner: Person, app: string, people: Person[]) {
  return call(owner.headers, 'PUT', `${app}/people`, {
    people: people.map(({ id }) => id),
  });
}

async function apps({ headers }: Person) {
  const { body } = await call(headers, 'GET', '/library/apps');

  return body.apps.map(
    ({
      artifactId,
      conversationId,
      from,
      guest,
      title,
    }: Record<string, unknown>) => [
      conversationId,
      artifactId,
      title,
      from,
      guest,
    ]
  );
}

test('people an app is shared with can use it and nothing else in its chat', async () => {
  const [owner, guest, outsider] = await Promise.all([
    person(),
    person(),
    person(),
  ]);

  script(
    toolCall('artifact_create', { content: 'foo', id: 'bar', title: 'Bar' }),
    toolCall('artifact_create', { content: 'foo', id: 'baz', title: 'Baz' }),
    fauxAssistantMessage('qux')
  );

  const id = await chat(owner.headers, { content: 'foo' });

  const path = `/conversations/${id}`;
  const app = `${path}/artifacts/bar`;

  await setPeople(owner, app, [guest]);

  const reach = ({ headers }: Person) =>
    Promise.all([
      status(headers, 'GET', app),
      status(headers, 'PUT', `${app}/state?key=foo`, { value: '1' }),
      status(headers, 'GET', `${app}/state?key=foo`),
      status(headers, 'GET', `${path}/app-events`),
    ]);

  const beyond = ({ headers }: Person) =>
    Promise.all([
      status(headers, 'GET', path),
      status(headers, 'GET', `${path}/entries`),
      status(headers, 'GET', `${path}/events`),
      status(headers, 'GET', `${path}/artifacts/baz`),
      status(headers, 'GET', `${path}/artifacts/baz/state?key=foo`),
      status(headers, 'GET', `${app}/versions`),
      status(headers, 'GET', `${app}/people`),
      status(headers, 'PUT', `${app}/people`, { people: [] }),
      status(headers, 'PATCH', app, { title: 'foo' }),
      status(headers, 'POST', `${app}/ask`, { prompt: 'foo' }),
    ]);

  const listed = await apps(guest);

  const used = {
    beyond: await beyond(guest),
    guest: await reach(guest),
    outsider: await reach(outsider),
  };

  await call(owner.headers, 'DELETE', path);

  expect({
    ...used,
    listed,
    trashed: [await reach(guest), await apps(guest)],
  }).toEqual({
    beyond: [404, 404, 404, 404, 404, 404, 404, 404, 404, 404],
    guest: [200, 204, 200, 200],
    listed: [[id, 'bar', 'Bar', owner.name, true]],
    outsider: [404, 404, 404, 404],
    trashed: [[200, 204, 200, 200], [[id, 'bar', 'Bar', owner.name, true]]],
  });
});

test('an app stops for people who leave it or are removed from it', async () => {
  const [owner, leaver, removed] = await Promise.all([
    person(),
    person(),
    person(),
  ]);

  const id = await artifactChat(owner.headers);

  await settle(id);

  const app = `/conversations/${id}/artifacts/bar`;

  await setPeople(owner, app, [leaver, removed]);

  const reader = (
    await raw(removed.headers, `/conversations/${id}/app-events`)
  ).body
    ?.pipeThrough(new TextDecoderStream())
    .getReader();

  await reader?.read();

  await call(leaver.headers, 'POST', `${app}/leave`);

  const { body: left } = await call(owner.headers, 'GET', `${app}/people`);

  await setPeople(owner, app, []);

  expect({
    left: left.people,
    listed: [await apps(leaver), await apps(removed)],
    opened: [
      await status(leaver.headers, 'GET', app),
      await status(removed.headers, 'GET', app),
    ],
    stream: await reader?.read(),
  }).toEqual({
    left: [{ id: removed.id, image: null, name: removed.name }],
    listed: [[], []],
    opened: [404, 404],
    stream: { done: true, value: undefined },
  });
});

test('two changes at once to who has an app both work', async () => {
  const [owner, first, second, third] = await Promise.all([
    person(),
    person(),
    person(),
    person(),
  ]);

  const id = await artifactChat(owner.headers);

  await settle(id);

  const app = `/conversations/${id}/artifacts/bar`;

  await setPeople(owner, app, [first, second]);

  expect(
    await blocked(
      (tx) =>
        tx
          .insert(schema.appMember)
          .values({ artifactId: 'bar', conversationId: id, userId: third.id }),
      [
        () => setPeople(owner, app, [third, first]),
        () => setPeople(owner, app, [third, second]),
      ]
    )
  ).toEqual([204, 204]);
});

test('an app a fork started with can be shared from the fork', async () => {
  const [owner, guest] = await Promise.all([person(), person()]);

  const id = await artifactChat(owner.headers);

  const fork = await branch(owner.headers, id, { kind: 'fork' });

  const app = `/conversations/${fork}/artifacts/bar`;

  await setPeople(owner, app, [guest]);

  expect(await status(guest.headers, 'GET', app)).toBe(200);
});

test('people hear about saves only in the app shared with them', async () => {
  const [owner, guest] = await Promise.all([person(), person()]);

  script(
    toolCall('artifact_create', { content: 'foo', id: 'bar', title: 'Bar' }),
    toolCall('artifact_create', { content: 'foo', id: 'baz', title: 'Baz' }),
    fauxAssistantMessage('qux')
  );

  const id = await chat(owner.headers, { content: 'foo' });

  const artifacts = `/conversations/${id}/artifacts`;

  await setPeople(owner, `${artifacts}/bar`, [guest]);

  const reader = (
    await raw(guest.headers, `/conversations/${id}/app-events`)
  ).body
    ?.pipeThrough(new TextDecoderStream())
    .getReader();

  const heard = [(await reader?.read())?.value];

  for (const app of ['baz', 'bar']) {
    await call(owner.headers, 'PUT', `${artifacts}/${app}/state?key=foo`, {
      value: '1',
    });
  }

  heard.push((await reader?.read())?.value);

  await reader?.cancel();

  expect(heard).toEqual([
    'event: ready\ndata: \n\n',
    'event: saved\ndata: {"artifactId":"bar","key":"foo"}\n\n',
  ]);
});

test('Lab uses an app shared on its own from the person’s chats', async () => {
  const [owner, guest] = await Promise.all([person(), person()]);

  const id = await artifactChat(owner.headers);

  await settle(id);

  const app = `/conversations/${id}/artifacts/bar`;

  await setPeople(owner, app, [guest]);

  script(
    toolCall('artifact_state_update', {
      chat: id,
      id: 'bar',
      key: 'foo',
      value: '1',
    }),
    fauxAssistantMessage('done')
  );

  const own = await chat(guest.headers, { content: 'foo' });

  expect({
    agent: await toolOutputs(guest.headers, own),
    saved: (await call(owner.headers, 'GET', `${app}/state?key=foo`)).body,
  }).toEqual({
    agent: ['Changed "foo" in "Baz" (bar).'],
    saved: { value: '1' },
  });
});

test('an app shows people only the pictures it uses', async () => {
  const [owner, guest] = await Promise.all([person(), person()]);

  await chat(owner.headers, {
    attachments: ['foo', 'bar'].map((name) => ({
      data: 'Zm9v',
      mimeType: 'image/png',
      name,
      type: 'image',
    })),
    content: 'foo',
    model: { id: 'anthropic/claude-haiku-5.5', provider: 'vercel-ai-gateway' },
  });

  await settle();

  const { body } = await call(owner.headers, 'GET', '/library');

  const [used, unused] = body.items.map(({ id }: { id: number }) => id);

  script(
    toolCall('artifact_create', {
      content: `lab-image:${used}`,
      id: 'bar',
      title: 'Baz',
    }),
    fauxAssistantMessage('qux')
  );

  const id = await chat(owner.headers, { content: 'foo' });

  const app = `/conversations/${id}/artifacts/bar`;

  await setPeople(owner, app, [guest]);

  expect([
    await status(guest.headers, 'GET', `${app}/images/${used}`),
    await status(guest.headers, 'GET', `${app}/images/${unused}`),
    await status(guest.headers, 'GET', `/library/${used}`),
  ]).toEqual([200, 404, 404]);
});
