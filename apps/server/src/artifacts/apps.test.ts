import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import { call, chat } from '../../test/client';
import { script, toolCall } from '../../test/models';
import { db } from '../core/db';
import { appPipeline } from './apps';

test('apps are listed once under their latest title until their chat is deleted', async () => {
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
    trashed: [],
  });
});
