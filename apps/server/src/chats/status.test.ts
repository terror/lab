import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import type { ConversationView } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { helperModels } from '@lab/harness';
import { expect, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import { create, spent } from '../../test/client';
import { db } from '../core/db';
import * as reports from '../core/report';
import { models } from '../models/models';
import { subscribeStatus } from './status';

function view(thinking: string) {
  return {
    docs: {
      'pi.agent': {
        model: {
          modelId: 'alibaba/qwen3-coder',
          provider: 'vercel-ai-gateway',
        },
      },
      'pi.live': {
        generation: {
          attempt: 1,
          message: { content: [{ thinking, type: 'thinking' }] },
        },
      },
    },
  } as unknown as ConversationView;
}

test('thinking is summarized once for every tab watching a chat', async () => {
  const id = await create(await signIn());

  const sent: string[] = [];

  const subscribe = (tab: string) =>
    subscribeStatus(id, async (status) => {
      sent.push(`${tab}: ${status}`);
    });

  const [foo, bar] = [subscribe('foo'), subscribe('bar')];

  const complete = spyOn(models, 'completeSimple').mockResolvedValueOnce(
    fauxAssistantMessage('"foo."')
  );

  await Promise.all([
    foo.report(view('foo'.repeat(100))),
    bar.report(view('foo'.repeat(100))),
  ]);

  await foo.report(view('foo'.repeat(200)));

  foo.unsubscribe();
  bar.unsubscribe();

  expect({
    models: complete.mock.calls.map(([model]) => model.id),
    sent,
  }).toEqual({
    models: ['anthropic/claude-haiku-5.5'],
    sent: ['foo: foo', 'bar: foo'],
  });
});

test('the status line stops quietly when its spending is refused', async () => {
  const id = await create(await signIn());

  const complete = spyOn(models, 'completeSimple').mockResolvedValue(
    fauxAssistantMessage('foo')
  );

  const reported = spyOn(reports, 'report').mockReturnValue(undefined);

  const sent: string[] = [];

  async function check(calls: number, errors: Error[]) {
    const status = subscribeStatus(id, async (value) => {
      sent.push(value);
    });

    await status.report(view('foo'.repeat(100)));

    status.unsubscribe();

    expect({
      calls: complete.mock.calls.length,
      errors: reported.mock.calls.map(([error]) => error),
    }).toEqual({ calls, errors });
  }

  await check(1, []);

  await spent(id, 25);

  await check(1, []);

  await db
    .delete(schema.usageEvent)
    .where(eq(schema.usageEvent.conversationId, id));

  const error = new Error('bar');

  spyOn(db, 'select').mockImplementationOnce(() => {
    throw error;
  });

  await check(1, [error]);
  await check(2, [error]);

  expect(sent).toEqual(['foo', 'foo']);
});

function helper(provider: string, modelId: string) {
  return helperModels(models, { modelId, provider }).map(({ id }) => id);
}

test('helper models stay on the conversation provider', () => {
  const [groq] = models.getModels('groq');

  expect([
    helper('vercel-ai-gateway', 'alibaba/qwen3-coder'),
    helper('groq', groq?.id ?? ''),
    helper('groq', 'foo'),
  ]).toEqual([
    ['anthropic/claude-haiku-5.5', 'alibaba/qwen3-coder'],
    [groq?.id ?? ''],
    [],
  ]);
});
