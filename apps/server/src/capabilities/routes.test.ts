import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { expect, test } from 'bun:test';

import { signIn } from '../../test/auth';
import { branch, call, chat, entries } from '../../test/client';
import { script, toolCall } from '../../test/models';
import { db } from '../core/db';

test('a capability counts as tried once a chat has used it', async () => {
  const headers = await signIn();

  const before = await call(headers, 'GET', '/capabilities');

  script(
    toolCall('plan_update', { steps: [{ status: 'pending', text: 'foo' }] }),
    fauxAssistantMessage('bar')
  );

  const id = await chat(headers, { content: 'baz' });

  const { body: session } = await call(headers, 'GET', '/auth/get-session');

  await db.insert(schema.artifactState).values({
    artifactId: 'foo',
    conversationId: id,
    key: 'bar',
    ownerId: session.user.id,
    value: '1',
  });

  await branch(headers, id, {
    entryId: (await entries(headers, id)).at(-1)!.id,
    kind: 'retry',
  });

  script(fauxAssistantMessage('bar'));

  await chat(headers, { content: 'baz' });

  const after = await call(headers, 'GET', '/capabilities');

  expect({ after: after.body, before: before.body }).toEqual({
    after: {
      fresh: false,
      ready: { images: false, web: false },
      tried: {
        apps: true,
        branches: true,
        helpers: false,
        images: false,
        plan: true,
        schedules: false,
      },
    },
    before: {
      fresh: true,
      ready: { images: false, web: false },
      tried: {
        apps: false,
        branches: false,
        helpers: false,
        images: false,
        plan: false,
        schedules: false,
      },
    },
  });
});
