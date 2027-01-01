import {
  type AssistantMessage,
  fauxAssistantMessage,
  fauxToolCall,
} from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { expect, spyOn, test } from 'bun:test';

import { signInAdmin } from '../../test/auth';
import {
  call,
  chat,
  connectProvider,
  create,
  dictate,
  entries,
  failTool,
  settle,
  spent,
} from '../../test/client';
import { prompts, script, toolCall } from '../../test/models';
import { person, say } from '../../test/people';
import { chatState } from '../chats/activity';
import { db } from '../core/db';
import * as reports from '../core/report';
import { env } from '../env';
import { blocked } from '../extensions';
import { models } from '../models/models';
import { takeaway } from '../push/takeaway';
import { charge } from './helpers';
import { checkSpend } from './spend';

function over(limit: string) {
  return `You’ve used this month’s ${limit} limit. Ask the admin to raise it.`;
}

test('everything that spends stops at the limit', async () => {
  const { headers, id: ownerId } = await person();

  await connectProvider(await signInAdmin(), 'vercel-ai-gateway');

  script(
    toolCall('artifact_create', { content: 'foo', id: 'bar', title: 'Baz' }),
    fauxAssistantMessage('foo '.repeat(50))
  );

  const id = await chat(headers, { content: 'foo' });

  await spent(id, 25);

  const { body } = await call(headers, 'GET', '/conversations/unread');

  const complete = spyOn(models, 'completeSimple');

  const fetched = spyOn(globalThis, 'fetch');

  const path = `/conversations/${id}`;

  const entryId = (await entries(headers, id)).at(-1)?.id;

  const refused = { body: { error: over('$20.00') }, status: 402 };

  const [status, answer] = await dictate(headers, 'audio/webm');

  expect({
    alert: await takeaway(
      { finishedAt: body.chats[0].finishedAt, id },
      ownerId
    ),
    app: await call(headers, 'POST', `${path}/artifacts/bar/ask`, {
      prompt: 'foo',
    }),
    calls: [...complete.mock.calls, ...fetched.mock.calls],
    dictated: { body: answer, status },
    regenerated: await call(headers, 'POST', `${path}/branches`, {
      entryId,
      kind: 'retry',
    }),
    retried: await call(headers, 'POST', `${path}/retry`, {}),
  }).toEqual({
    alert: undefined,
    app: refused,
    calls: [],
    dictated: refused,
    regenerated: refused,
    retried: refused,
  });
});

test('the limit comes from the person’s membership', async () => {
  const table = schema.workspaceMember;

  const lockedOut = 'This account can’t use Lab';

  async function check(
    change: Partial<typeof table.$inferInsert>,
    expected: string
  ) {
    const { email, id } = await person();

    await db.insert(table).values({ ...change, email });

    await db.insert(schema.usageEvent).values({
      ...charge({ cost: 25, kind: 'web', model: 'foo', provider: 'bar' }),
      ownerId: id,
    });

    expect(
      await checkSpend(id).then(
        () => 'allowed',
        ({ message }) => message
      )
    ).toBe(expected);
  }

  await check({ monthlyLimit: null }, over('$20.00'));
  await check({ monthlyLimit: 30 }, 'allowed');
  await check({ monthlyLimit: 5 }, over('$5.00'));
  await check({ suspendedAt: new Date() }, lockedOut);
  await check({ removedAt: new Date() }, lockedOut);

  env.LAB_ALLOWED_EMAILS = [];

  await check({ allowedByServer: true }, lockedOut);

  await db.delete(table);
});

test('a run stops at the limit when its tools fail', async () => {
  const owner = await person();

  failTool('web_fetch');

  const failing = fauxToolCall('web_fetch', { url: 'foo' });

  async function stops(
    calls: ReturnType<typeof fauxToolCall>[],
    ...earlier: AssistantMessage[]
  ) {
    env.LAB_MONTHLY_LIMIT = undefined;

    const id = await create(owner.headers);

    await spent(id);

    const before = prompts.length;

    script(...earlier, () => {
      env.LAB_MONTHLY_LIMIT = 1;

      return fauxAssistantMessage(calls, { stopReason: 'toolUse' });
    });

    await say(owner, id, 'foo');
    await settle(id);

    const { activity } = await chatState(id);

    expect({ activity, turns: prompts.length - before }).toEqual({
      activity: 'idle',
      turns: earlier.length + 1,
    });
  }

  await stops([failing]);
  await stops([failing, fauxToolCall('library_search', {})]);
  await stops(
    [failing],
    toolCall('delegate', { tasks: [{ prompt: 'foo', title: 'bar' }] })
  );
});

test('a run carries on when its spending can’t be read', async () => {
  const id = await chat((await person()).headers, { content: 'foo' });

  await spent(id, 25);

  const reported = spyOn(reports, 'report').mockReturnValue(undefined);

  const error = new Error('foo');

  const select = db.select.bind(db);

  const mocked = spyOn(db, 'select');

  for (const earlier of [0, 1, 2]) {
    for (let read = 0; read < earlier; read += 1) {
      mocked.mockImplementationOnce(select);
    }

    mocked.mockImplementationOnce(() => {
      throw error;
    });

    expect(await blocked(id)).toBe(false);
  }

  expect(reported.mock.calls).toEqual([[error], [error], [error]]);
  expect(await blocked(id)).toBe(true);
});
