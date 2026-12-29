import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { expect, spyOn, test } from 'bun:test';
import { and, eq } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import { chat } from '../../test/client';
import { db } from '../core/db';
import * as payer from '../transcript/payer';
import { flushHelperUsage, recordHelperUsage } from './helpers';

test('usage that could not be saved is saved later', async () => {
  const id = await chat(await signIn(), { content: 'foo' });

  spyOn(console, 'error').mockImplementation(() => undefined);

  spyOn(payer, 'chatPayer').mockRejectedValueOnce(new Error('bar'));

  recordHelperUsage(id, 'status', fauxAssistantMessage('baz'));

  await Bun.sleep(1_500);

  await flushHelperUsage();

  expect(
    await db.$count(
      schema.usageEvent,
      and(
        eq(schema.usageEvent.conversationId, id),
        eq(schema.usageEvent.kind, 'status')
      )
    )
  ).toBe(1);
});
