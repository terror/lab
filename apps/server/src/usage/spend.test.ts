import {
  type AssistantMessage,
  fauxAssistantMessage,
  fauxToolCall,
} from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { expect, onTestFinished, spyOn, test } from 'bun:test';
import { and, eq } from 'drizzle-orm';

import { signInAdmin } from '../../test/auth';
import {
  call,
  chat,
  create,
  dictate,
  entries,
  failTool,
  settle,
  spent,
} from '../../test/client';
import { prompts, script, toolCall } from '../../test/models';
import {
  type Person,
  join,
  person,
  say,
  secondWorkspaceOf,
} from '../../test/people';
import { chatState } from '../chats/activity';
import { credentials } from '../core/credentials';
import { db } from '../core/db';
import * as reports from '../core/report';
import { env } from '../env';
import { blocked } from '../extensions';
import { workspaceModels } from '../models/models';
import { takeaway } from '../push/takeaway';
import { purgeChat } from '../trash/chats';
import { charge, recordUsage } from './helpers';
import { checkSpend, monthSpend, monthSpends } from './spend';

const workspaces = [1, 2];

const lockedOut = 'This account can’t use Lab';

function over(limit: string) {
  return `You’ve used this month’s ${limit} limit. Ask the admin to raise it.`;
}

function months(userId: string) {
  return Promise.all(
    workspaces.map((workspaceId) => monthSpend({ userId, workspaceId }))
  );
}

async function chats(owner: Person) {
  const projectId = await secondWorkspaceOf(owner);

  return [
    await chat(owner.headers, { content: 'foo' }),
    await chat(owner.headers, { content: 'foo', projectId }),
  ] as const;
}

test('spending in one workspace doesn’t use up the limit of another', async () => {
  const owner = await person();

  const [first, second] = await chats(owner);

  await spent(first, 3);
  await spent(second, 25);

  const page = await call(await signInAdmin(), 'GET', '/people');

  expect({
    everyone: await Promise.all(
      workspaces.map(async (id) => (await monthSpends(id)).get(owner.id))
    ),
    months: await months(owner.id),
    page: page.body.people.find(({ id }: { id: string }) => id === owner.id)
      .spent,
    said: [
      (await say(owner, first, 'foo')).status,
      await say(owner, second, 'foo'),
    ],
    stopped: [await blocked(first), await blocked(second)],
  }).toEqual({
    everyone: [3, 25],
    months: [3, 25],
    page: 3,
    said: [202, { body: { error: over('$20.00') }, status: 402 }],
    stopped: [false, true],
  });

  env.LAB_MONTHLY_LIMIT = 3;

  expect((await say(owner, first, 'foo')).status).toBe(402);
});

test('everything that spends stops at the limit of its workspace', async () => {
  const owner = await person();

  const { headers } = owner;

  const projectId = await secondWorkspaceOf(owner);

  const keys = credentials(2);

  await keys.modify('vercel-ai-gateway', async () => ({
    key: 'foo',
    type: 'api_key',
  }));

  onTestFinished(() => keys.delete('vercel-ai-gateway'));

  script(
    toolCall('artifact_create', { content: 'foo', id: 'bar', title: 'Baz' }),
    fauxAssistantMessage('foo '.repeat(50))
  );

  const id = await chat(headers, { content: 'foo', projectId });

  await spent(id, 25);

  const { body } = await call(headers, 'GET', '/conversations/unread');

  const complete = spyOn(workspaceModels(2), 'completeSimple');

  const fetched = spyOn(globalThis, 'fetch');

  const path = `/conversations/${id}`;

  const entryId = (await entries(headers, id)).at(-1)?.id;

  const refused = { body: { error: over('$20.00') }, status: 402 };

  const [status, answer] = await dictate(headers, 'audio/webm', '/w/2');

  expect({
    alert: await takeaway(
      { finishedAt: body.chats[0].finishedAt, id },
      owner.id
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

async function checkLimits(
  userId: string,
  seat: Parameters<typeof join>[1] | undefined,
  expected: string[]
) {
  if (seat) {
    await join(userId, seat);
  }

  await db.insert(schema.usageEvent).values(
    workspaces.map((workspaceId) => ({
      ...charge({ cost: 25, kind: 'web', model: 'foo', provider: 'bar' }),
      ownerId: userId,
      workspaceId,
    }))
  );

  expect(
    await Promise.all(
      workspaces.map((workspaceId) =>
        checkSpend({ userId, workspaceId }).then(
          () => 'allowed',
          ({ message }) => message
        )
      )
    )
  ).toEqual(expected);
}

test('the limit comes from the person’s seat in the workspace', async () => {
  const { body } = await call(await signInAdmin(), 'GET', '/auth/get-session');

  const usual = over('$20.00');

  await checkLimits(body.user.id, {}, ['allowed', usual]);
  await checkLimits((await person()).id, { role: 'admin' }, [usual, 'allowed']);
  await checkLimits((await person()).id, { monthlyLimit: 30 }, [
    usual,
    'allowed',
  ]);
  await checkLimits((await person()).id, { monthlyLimit: 5 }, [
    usual,
    over('$5.00'),
  ]);
  await checkLimits((await person()).id, { suspendedAt: new Date() }, [
    usual,
    lockedOut,
  ]);
  await checkLimits((await person()).id, { removedAt: new Date() }, [
    usual,
    lockedOut,
  ]);
  await checkLimits((await person()).id, undefined, [usual, lockedOut]);
});

test('whoever asks in a shared chat pays, in the workspace of the chat', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const projectId = await secondWorkspaceOf(owner);

  const id = await chat(owner.headers, { content: 'foo', projectId });

  await call(owner.headers, 'PUT', `/conversations/${id}/people`, {
    people: [member.id],
  });

  const refused = await say(member, id, '@Lab foo');

  await join(member.id);

  await say(member, id, '@Lab foo');
  await settle(id);

  const table = schema.usageEvent;

  const charged = await db
    .select({ ownerId: table.ownerId, workspaceId: table.workspaceId })
    .from(table)
    .where(and(eq(table.conversationId, id), eq(table.kind, 'response')))
    .orderBy(table.entryId);

  expect({ charged, refused }).toEqual({
    charged: [
      { ownerId: owner.id, workspaceId: 2 },
      { ownerId: member.id, workspaceId: 2 },
    ],
    refused: { body: { error: lockedOut }, status: 403 },
  });
});

test('a run stops when its asker has no seat in the workspace of the chat', async () => {
  const owner = await person();

  const [first, second] = await chats(owner);

  await db
    .delete(schema.workspaceMember)
    .where(eq(schema.workspaceMember.email, `${owner.id}@bar.test`));

  expect([await blocked(first), await blocked(second)]).toEqual([false, true]);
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

test('what a deleted chat used still counts in its workspace', async () => {
  const owner = await person();

  const [, id] = await chats(owner);

  await spent(id, 3);

  await call(owner.headers, 'DELETE', `/conversations/${id}`);
  await purgeChat(owner.id, id);

  await recordUsage(
    id,
    charge({ cost: 1, kind: 'web', model: 'foo', provider: 'bar' })
  );

  expect(await months(owner.id)).toEqual([0, 4]);
});
