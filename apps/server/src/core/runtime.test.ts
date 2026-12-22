import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { expect, spyOn, test } from 'bun:test';
import { and, eq } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import { create } from '../../test/client';
import { recordHelperUsage } from '../usage/helpers';
import { db } from './db';
import { harness } from './harness';
import { closeLabHarness } from './runtime';

test('shutting down saves queued usage before the database closes', async () => {
  const id = await create(await signIn());

  const table = schema.usageEvent;

  const saved = Promise.withResolvers<{ model: string }[]>();

  spyOn(harness(), 'close').mockResolvedValue(undefined);

  spyOn(db.$client, 'close').mockImplementation(async () => {
    saved.resolve(
      await db
        .select({ model: table.model })
        .from(table)
        .where(and(eq(table.conversationId, id), eq(table.kind, 'artifact')))
    );
  });

  recordHelperUsage(id, 'artifact', {
    ...fauxAssistantMessage('foo'),
    model: 'bar',
  });

  await closeLabHarness();

  expect(await saved.promise).toEqual([{ model: 'bar' }]);
});
