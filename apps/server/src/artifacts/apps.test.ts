import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import { artifactChat, branch, call, chat, settle } from '../../test/client';
import { script, toolCall } from '../../test/models';
import { type Person, person, status } from '../../test/people';
import { db } from '../core/db';
import { appPipeline } from './apps';

test('apps are listed once under their latest title, also when their chat is deleted', async () => {
  const headers = await signIn();

  script(
    toolCall('artifact_create', {
      content: '<p>foo</p>',
      id: 'bar',
      title: 'Bar',
    }),
    toolCall('artifact_update', {
      content: '<p>baz</p>',
      id: 'bar',
      title: 'Baz qux',
    }),
    toolCall('artifact_update', {
      edits: [{ new: 'foo', old: 'missing' }],
      id: 'bar',
      title: 'Bob',
    }),
    fauxAssistantMessage('foo')
  );

  const id = await chat(headers, { content: 'foo' });

  const list = async (search = '') => {
    const { body } = await call(headers, 'GET', `/library/apps${search}`);

    return body.apps.map(
      ({
        artifactId,
        conversationId,
        title,
      }: Record<string, number | string>) => [conversationId, artifactId, title]
    );
  };

  const app = [id, 'bar', 'Baz qux'];

  const recorded = await list();

  await db.delete(schema.app).where(eq(schema.app.conversationId, id));

  await appPipeline.backfill();
  await appPipeline.backfill();

  const backfilled = await list();

  const { body: found } = await call(headers, 'GET', '/search?q=qux%20baz');

  const others = await call(await signIn(), 'GET', '/library/apps');

  const matches = [await list('?search=QUX%20baz'), await list('?search=bar')];

  await call(headers, 'DELETE', `/conversations/${id}`);

  expect({
    backfilled,
    found: found.apps.map(({ title }: { title: string }) => title),
    matches,
    others: others.body,
    recorded,
    trashed: await list(),
  }).toEqual({
    backfilled: [app],
    found: ['Baz qux'],
    matches: [[app], []],
    others: { apps: [] },
    recorded: [app],
    trashed: [app],
  });
});

test('an app deleted from a chat stays with its fork once that chat is deleted forever', async () => {
  const headers = await signIn();

  const id = await artifactChat(headers);

  const fork = await branch(headers, id, { kind: 'fork' });

  await call(headers, 'DELETE', `/conversations/${id}/artifacts/bar`);
  await call(headers, 'DELETE', `/conversations/${id}`);
  await call(headers, 'DELETE', `/trash/conversation/${id}`);

  const { body } = await call(headers, 'GET', '/library/apps');

  expect(body.apps).toEqual([
    expect.objectContaining({
      artifactId: 'bar',
      conversationId: fork,
      title: 'Baz',
    }),
  ]);
});

test('a deleted app is gone for everyone and stays gone', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const id = await artifactChat(owner.headers);

  await settle(id);

  const app = `/conversations/${id}/artifacts/bar`;

  await call(owner.headers, 'PUT', `${app}/state?key=foo`, { value: '1' });
  await call(owner.headers, 'PUT', `${app}/home`);
  await call(owner.headers, 'PUT', `${app}/people`, { people: [member.id] });

  const refused = await status(member.headers, 'DELETE', app);
  const deleted = await status(owner.headers, 'DELETE', app);

  await appPipeline.backfill();

  const fork = await branch(owner.headers, id, { kind: 'fork' });

  const seen = async ({ headers }: Person) => [
    await status(headers, 'GET', app),
    (await call(headers, 'GET', '/library/apps')).body.apps,
    (await call(headers, 'GET', '/conversations/home')).body.apps,
  ];

  expect({
    chat: await status(owner.headers, 'GET', `/conversations/${id}`),
    deleted,
    fork: await status(
      owner.headers,
      'GET',
      `/conversations/${fork}/artifacts/bar`
    ),
    member: await seen(member),
    owner: await seen(owner),
    refused,
    saved: await db.$count(
      schema.artifactState,
      eq(schema.artifactState.conversationId, id)
    ),
  }).toEqual({
    chat: 200,
    deleted: 204,
    fork: 404,
    member: [404, [], []],
    owner: [404, [], []],
    refused: 404,
    saved: 0,
  });
});
