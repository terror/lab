import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { expect, spyOn, test } from 'bun:test';
import { and, eq } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import { call, chat } from '../../test/client';
import { script } from '../../test/models';
import { db } from '../core/db';
import { conversationOwner } from '../core/records';
import { env } from '../env';
import { models } from '../models/models';
import { flushHelperUsage } from '../usage/helpers';
import { takeaway } from './takeaway';

async function finished(reply: string) {
  const headers = await signIn();

  script(fauxAssistantMessage(reply));

  const id = await chat(headers, { content: 'foo' });

  const { body } = await call(headers, 'GET', '/conversations/unread');

  const userId = (await conversationOwner(id)) ?? '';

  return {
    id,
    sum: () => takeaway({ finishedAt: body.chats[0].finishedAt, id }, userId),
  };
}

test('a short reply is its own takeaway', async () => {
  const { sum } = await finished('## foo\n\n**bar**');

  const complete = spyOn(models, 'completeSimple');

  expect([await sum(), complete.mock.calls.length]).toEqual(['foo bar', 0]);
});

test('a long reply is summed up within the spend limit', async () => {
  const { id, sum } = await finished('foo '.repeat(50));

  spyOn(console, 'error').mockImplementation(() => undefined);

  const complete = spyOn(models, 'completeSimple');

  complete.mockResolvedValueOnce(fauxAssistantMessage('**bar**\nbaz'));

  const summed = await sum();

  complete.mockRejectedValueOnce(new Error('qux'));

  const failed = await sum();

  env.LAB_MONTHLY_LIMIT = 0;

  const spent = await sum();

  await flushHelperUsage();

  expect({
    calls: complete.mock.calls.length,
    failed,
    recorded: await db.$count(
      schema.usageEvent,
      and(
        eq(schema.usageEvent.conversationId, id),
        eq(schema.usageEvent.kind, 'alert')
      )
    ),
    spent,
    summed,
  }).toEqual({
    calls: 2,
    failed: undefined,
    recorded: 1,
    spent: undefined,
    summed: 'bar baz',
  });
});
