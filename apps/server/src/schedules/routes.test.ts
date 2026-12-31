import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  type AssistantMessage,
  type FauxResponseStep,
  type Message,
  fauxAssistantMessage,
  fauxToolCall,
} from '@earendil-works/pi-ai';
import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { QuestionsDoc } from '@lab/harness';
import { expect, onTestFinished, setSystemTime, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { z } from 'zod';

import { idOf, signIn } from '../../test/auth';
import {
  answer as respond,
  answered,
  branch,
  call,
  chat,
  create,
  entries,
  pretendRunning,
  saying,
  settle,
  toolDetails,
  toolOutputs,
  untilAsked,
} from '../../test/client';
import { memoryProvider } from '../../test/computer';
import { connect, share } from '../../test/mac';
import { prompts, script, toolCall } from '../../test/models';
import { person } from '../../test/people';
import { project } from '../chats/projections';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { toConversationId } from '../core/ids';
import { conversationOwner } from '../core/records';
import { env } from '../env';
import { table } from '../http/table';
import { models } from '../models/models';
import { useSandboxProvider } from '../sandbox/active-provider';
import { runRequest } from '../transcript/runs';
import { runDueTasks, runNow, startScheduler } from './scheduler';
import { createTask, updateTask } from './service';

const task = {
  cron: '0 9 * * *',
  description: 'Every day at 9am',
  prompt: 'bar',
  timezone: 'UTC',
  title: 'foo',
};

async function ask(headers: Headers, answer: string, quiet = false) {
  script(
    toolCall('schedule_create', { ...task, quiet }, 'foo'),
    fauxAssistantMessage('baz')
  );

  const id = await answered(headers, [['foo', answer]]);

  return { id, outputs: await toolOutputs(headers, id) };
}

test('scheduled tasks need approval and run once when due', async () => {
  const headers = await signIn();

  const denied = await ask(headers, 'denied');

  const approved = await ask(headers, 'approved');

  const [created] = (await call(headers, 'GET', '/schedules')).body.tasks;

  await db
    .update(schema.scheduledTask)
    .set({ nextRunAt: new Date('2026-01-01T00:00:00Z') })
    .where(eq(schema.scheduledTask.id, created.id));

  const now = new Date('2026-01-01T00:00:30Z');

  await runDueTasks(now);
  await runDueTasks(now);

  const [ran] = await db
    .select()
    .from(schema.scheduledTask)
    .where(eq(schema.scheduledTask.id, created.id));

  await settle(ran?.conversationId ?? undefined);

  const chats = await db
    .select({ title: schema.conversation.title })
    .from(schema.conversation)
    .where(
      eq(schema.conversation.id, ran?.conversationId ?? toConversationId(0))
    );

  const listed = await call(headers, 'GET', '/schedules');

  script(
    toolCall('schedule_update', { id: created.id, timezone: 'Foo/Bar' }),
    fauxAssistantMessage('baz')
  );

  const updating = await chat(headers, { content: 'foo' });

  const invalid = await toolOutputs(headers, updating);

  script(
    toolCall('schedule_update', { cron: '* * * * *', id: created.id }, 'foo'),
    fauxAssistantMessage('baz')
  );

  const retiming = await answered(headers, [['foo', 'denied']]);

  const approvals = [
    ...(await toolDetails(headers, approved.id)),
    ...(await toolDetails(headers, retiming)),
  ].map((detail) => z.object({ approval: z.unknown() }).parse(detail).approval);

  const paused = await call(headers, 'PATCH', `/schedules/${created.id}`, {
    enabled: false,
  });

  await call(headers, 'DELETE', `/schedules/${created.id}`);

  expect({
    approvals,
    approved: approved.outputs,
    chat: [created.conversationId, ran?.conversationId],
    chats: chats.length,
    conversationId: listed.body.tasks[0].conversationId,
    denied: denied.outputs,
    invalid,
    lastRunAt: ran?.lastRunAt?.toISOString(),
    nextRunAt: ran?.nextRunAt?.toISOString(),
    paused: [paused.body.task.enabled, paused.body.task.nextRunAt],
    remaining: (await call(headers, 'GET', '/schedules')).body.tasks,
  }).toEqual({
    approvals: [
      {
        action: 'Schedule “foo”',
        decision: 'approved',
        summary: ['Every day at 9:00 AM, UTC', 'bar'],
      },
      {
        action: 'Change the “foo” scheduled task',
        decision: 'denied',
        summary: ['Schedule: Every minute'],
      },
    ],
    approved: [
      `Scheduled [${created.id}] foo: Every day at 9am (0 9 * * *, UTC, next run ${created.nextRunAt}).`,
    ],
    chat: [approved.id, approved.id],
    chats: 1,
    conversationId: ran?.conversationId,
    denied: ['The user declined to schedule this task.'],
    invalid: ['Unknown timezone: Foo/Bar'],
    lastRunAt: '2026-01-01T00:00:30.000Z',
    nextRunAt: '2026-01-01T09:00:00.000Z',
    paused: [false, null],
    remaining: [],
  });
});

test('the reported timezone must be a known one', async () => {
  const headers = await signIn();

  expect(
    await call(headers, 'PUT', '/schedules/timezone', { timezone: 'Foo/Bar' })
  ).toEqual({
    body: { error: 'Unknown timezone' },
    status: 400,
  });
});

test('tasks skip runs while their chat is in the trash', async () => {
  const headers = await signIn();

  const { id } = await ask(headers, 'approved');

  const [created] = (await call(headers, 'GET', '/schedules')).body.tasks;

  await call(headers, 'DELETE', `/conversations/${id}`);

  await db
    .update(schema.scheduledTask)
    .set({ nextRunAt: new Date('2026-01-01T00:00:00Z') })
    .where(eq(schema.scheduledTask.id, created.id));

  await runDueTasks(new Date('2026-01-01T00:00:30Z'));

  const [ran] = await db
    .select()
    .from(schema.scheduledTask)
    .where(eq(schema.scheduledTask.id, created.id));

  const trashed = {
    lastError: ran?.lastError,
    chats: (await call(headers, 'GET', '/conversations?filter=all')).body
      .conversations,
    listed: (await call(headers, 'GET', '/schedules')).body.tasks[0]
      .conversationId,
    run: await call(headers, 'POST', `/schedules/${created.id}/run`),
    searched: (await call(headers, 'GET', '/search?q=foo')).body.schedules[0]
      .conversationId,
    stored: ran?.conversationId,
  };

  await call(headers, 'POST', `/trash/conversation/${id}/restore`);

  expect({
    restored: (await call(headers, 'GET', '/schedules')).body.tasks[0]
      .conversationId,
    trashed,
  }).toEqual({
    restored: id,
    trashed: {
      chats: [],
      lastError: 'This task’s chat is in the Trash',
      listed: null,
      run: {
        body: { error: 'This task’s chat is in the Trash' },
        status: 409,
      },
      searched: null,
      stored: id,
    },
  });
});

test('changing what a task does asks first, and the runs a removed user missed are skipped', async () => {
  const headers = await signIn();

  await ask(headers, 'approved');

  const [created] = (await call(headers, 'GET', '/schedules')).body.tasks;

  script(
    toolCall('schedule_update', { id: created.id, prompt: 'qux' }, 'qux'),
    fauxAssistantMessage('baz')
  );

  const id = await answered(headers, [['qux', 'denied']]);

  const declined = await toolOutputs(headers, id);

  await db
    .update(schema.scheduledTask)
    .set({ nextRunAt: new Date('2026-01-01T00:00:00Z') })
    .where(eq(schema.scheduledTask.id, created.id));

  env.LAB_ALLOWED_EMAILS = [];

  const now = new Date('2026-01-01T00:00:30Z');

  await runDueTasks(now);

  env.LAB_ALLOWED_EMAILS = ['*'];

  await runDueTasks(now);

  const [stored] = await db
    .select({
      lastRunAt: schema.scheduledTask.lastRunAt,
      nextRunAt: schema.scheduledTask.nextRunAt,
      prompt: schema.scheduledTask.prompt,
    })
    .from(schema.scheduledTask)
    .where(eq(schema.scheduledTask.id, created.id));

  expect({ declined, stored }).toEqual({
    declined: ['The user declined to change this task.'],
    stored: {
      lastRunAt: null,
      nextRunAt: new Date('2026-01-01T09:00:00Z'),
      prompt: 'bar',
    },
  });
});

test('changing when a task runs or how it reads asks first', async () => {
  const headers = await signIn();

  await ask(headers, 'approved');

  const [created] = (await call(headers, 'GET', '/schedules')).body.tasks;

  async function declines(
    change: { description?: string; timezone?: string; title?: string },
    ...summary: string[]
  ) {
    script(
      toolCall('schedule_update', { id: created.id, ...change }, 'foo'),
      fauxAssistantMessage('baz')
    );

    const id = await answered(headers, [['foo', 'denied']]);

    expect({
      details: await toolDetails(headers, id),
      tasks: (await call(headers, 'GET', '/schedules')).body.tasks,
    }).toEqual({
      details: [
        {
          approval: {
            action: 'Change the “foo” scheduled task',
            decision: 'denied',
            summary,
          },
        },
      ],
      tasks: [created],
    });
  }

  await declines({ description: 'qux' }, 'Description: qux');
  await declines(
    { timezone: 'Asia/Tokyo', title: 'bar' },
    'Name: bar',
    'Schedule: Every day at 9:00 AM, Tokyo time'
  );
});

test('a task’s description follows its schedule', async () => {
  const headers = await signIn();

  await ask(headers, 'approved');

  const [{ id }] = (await call(headers, 'GET', '/schedules')).body.tasks;

  script(
    toolCall('schedule_update', { cron: '0 7 31 * *', id }),
    toolCall('schedule_update', { cron: '0 7 * * *', id }, 'bar'),
    fauxAssistantMessage('baz')
  );

  const changing = await answered(headers, [['bar', 'approved']]);

  const [{ cron, description }] = (await call(headers, 'GET', '/schedules'))
    .body.tasks;

  expect({
    cron,
    description,
    refused: (await toolOutputs(headers, changing))[0],
  }).toEqual({
    cron: '0 7 * * *',
    description: 'Every day at 7:00 AM, UTC',
    refused: 'Pass a description of the new schedule too.',
  });
});

test('you can change a task yourself, and its description follows', async () => {
  const headers = await signIn();

  await ask(headers, 'approved');

  const [created] = (await call(headers, 'GET', '/schedules')).body.tasks;

  const change = (json: object) =>
    call(headers, 'PATCH', `/schedules/${created.id}`, json);

  const changed = {
    computer: 'mac',
    cron: '30 7 * * 1-5',
    prompt: 'baz',
    quiet: true,
    timezone: 'Asia/Tokyo',
    title: 'qux',
  };

  await change(changed);

  expect({
    refused: await change({ cron: '0 7 31 * *' }),
    tasks: (await call(headers, 'GET', '/schedules')).body.tasks,
  }).toEqual({
    refused: {
      body: { error: 'Pass a description of the new schedule too.' },
      status: 400,
    },
    tasks: [
      {
        ...created,
        ...changed,
        description: 'Every weekday at 7:30 AM, Tokyo time',
        nextRunAt: expect.any(String),
      },
    ],
  });
});

test('a task with no runs left can be paused and changed but not resumed', async () => {
  const headers = await signIn();

  const id = await chat(headers, { content: 'foo' });

  const [finished] = await db
    .insert(schema.scheduledTask)
    .values({
      ...task,
      cron: '0 0 31 2 *',
      ownerId: (await conversationOwner(id)) ?? '',
    })
    .returning({ id: schema.scheduledTask.id });

  const change = (enabled: boolean) =>
    call(headers, 'PATCH', `/schedules/${finished?.id}`, { enabled });

  const paused = await change(false);

  script(
    toolCall(
      'schedule_update',
      { id: finished?.id ?? 0, prompt: 'qux' },
      'foo'
    ),
    fauxAssistantMessage('baz')
  );

  await answered(headers, [['foo', 'approved']]);

  const [changed] = (await call(headers, 'GET', '/schedules')).body.tasks;

  expect({
    paused: [paused.status, paused.body.task?.enabled],
    prompt: changed.prompt,
    resumed: await change(true),
  }).toEqual({
    paused: [200, false],
    prompt: 'qux',
    resumed: {
      body: { error: 'Invalid schedule: it never runs.' },
      status: 400,
    },
  });
});

test('a schedule has five fields', async () => {
  const headers = await signIn();

  script(
    toolCall('schedule_create', { ...task, cron: '* * * * * *' }),
    toolCall('schedule_create', { ...task, cron: '0 30 9 * * *' }),
    fauxAssistantMessage('foo')
  );

  const id = await chat(headers, { content: 'foo' });

  expect(await toolOutputs(headers, id)).toEqual([
    "Invalid schedule: CronPattern: mode '5-part' requires exactly 5 parts, but pattern '* * * * * *' has 6 parts.",
    "Invalid schedule: CronPattern: mode '5-part' requires exactly 5 parts, but pattern '0 30 9 * * *' has 6 parts.",
  ]);
});

test('a one-time task runs once, even behind a waiting question', async () => {
  const headers = await signIn();

  const once = { ...task, cron: '2126-01-31T09:00', timezone: 'Asia/Tokyo' };

  script(
    toolCall('schedule_create', { ...once, cron: '2020-01-31T09:00' }),
    toolCall('schedule_create', { ...once, cron: '2126-01-31T09:00Z' }),
    toolCall('schedule_create', once, 'foo'),
    fauxAssistantMessage('baz')
  );

  const id = await answered(headers, [['foo', 'approved']]);

  const [past, offset] = await toolOutputs(headers, id);

  const listed = async () => {
    const [{ description, enabled, lastError, nextRunAt }] = (
      await call(headers, 'GET', '/schedules')
    ).body.tasks;

    return { description, enabled, lastError, nextRunAt };
  };

  const before = await listed();

  script(
    toolCall('ask_user', { options: ['foo', 'bar'], question: 'baz' }, 'qux')
  );

  for (const content of ['quux', 'corge']) {
    await call(headers, 'POST', `/conversations/${id}/messages`, { content });
  }

  await db
    .update(schema.scheduledTask)
    .set({
      cron: '2001-01-01T09:00',
      nextRunAt: new Date('2001-01-01T00:00:00Z'),
    })
    .where(eq(schema.scheduledTask.conversationId, id));

  await runDueTasks(new Date('2001-01-01T00:00:10Z'));
  await runDueTasks(new Date('2001-01-02T00:00:00Z'));

  const description =
    'Once on Thursday, January 31, 2126 at 9:00 AM, Tokyo time';

  const runs = await db.$count(
    schema.scheduledRun,
    eq(schema.scheduledRun.conversationId, id)
  );

  const shown = async () => {
    const text = await saying(headers)('schedule_list', 'GET', '/schedules');

    return text.trimEnd().split(/\s+/).at(-1);
  };

  const after = await listed();

  const ran = await shown();

  await db
    .update(schema.scheduledTask)
    .set({ lastRunAt: null })
    .where(eq(schema.scheduledTask.conversationId, id));

  expect({
    after,
    before,
    missed: await shown(),
    offset,
    past,
    ran,
    runs,
  }).toEqual({
    after: { description, enabled: true, lastError: null, nextRunAt: null },
    before: {
      description,
      enabled: true,
      lastError: null,
      nextRunAt: '2126-01-31T00:00:00.000Z',
    },
    missed: 'Missed',
    offset:
      'Invalid schedule: write a one-time run as 2027-01-31T09:00, without an offset.',
    past: 'Pick a time that hasn’t passed yet',
    ran: 'Done',
    runs: 1,
  });
});

test('only retiming a due task moves its run', async () => {
  const headers = await signIn();

  await ask(headers, 'approved');

  const due = new Date('2026-01-01T00:00:00Z');

  const [row] = await db
    .update(schema.scheduledTask)
    .set({ nextRunAt: due })
    .where(
      eq(
        schema.scheduledTask.id,
        (await call(headers, 'GET', '/schedules')).body.tasks[0].id
      )
    )
    .returning();

  async function moves(change: Parameters<typeof updateTask>[2]) {
    const result = await updateTask(row?.ownerId ?? '', row?.id ?? 0, change);

    return (
      result.kind === 'updated' && result.task.nextRunAt !== due.toISOString()
    );
  }

  expect([
    await moves({}),
    await moves({ prompt: 'baz', title: 'bar' }),
    await moves({ cron: task.cron, enabled: true, timezone: task.timezone }),
    await moves({ timezone: 'Asia/Tokyo' }),
  ]).toEqual([false, false, false, true]);
});

test('a running task can’t be given an invalid schedule', async () => {
  const headers = await signIn();

  await ask(headers, 'approved');

  const [row] = await db
    .select()
    .from(schema.scheduledTask)
    .where(
      eq(
        schema.scheduledTask.id,
        (await call(headers, 'GET', '/schedules')).body.tasks[0].id
      )
    );

  expect([
    await updateTask(row!.ownerId, row!.id, { cron: 'foo' }),
    await updateTask(row!.ownerId, row!.id, { timezone: 'Foo/Bar' }),
  ]).toEqual([
    {
      kind: 'invalid',
      message:
        "Invalid schedule: CronPattern: invalid configuration format ('foo'), exactly five, six, or seven space separated parts are required.",
    },
    { kind: 'invalid', message: 'Unknown timezone: Foo/Bar' },
  ]);
});

test('retiming a task while it resumes keeps its next run', async () => {
  const headers = await signIn();

  await ask(headers, 'approved');

  const { id } = (await call(headers, 'GET', '/schedules')).body.tasks[0];

  const paused = await call(headers, 'PATCH', `/schedules/${id}`, {
    enabled: false,
  });

  const [row] = await db
    .select()
    .from(schema.scheduledTask)
    .where(eq(schema.scheduledTask.id, id));

  const { retimed } = await db.transaction(async (tx) => {
    await tx
      .update(schema.scheduledTask)
      .set({ enabled: true, nextRunAt: new Date('2030-01-01T09:00:00Z') })
      .where(eq(schema.scheduledTask.id, id));

    const update = updateTask(row?.ownerId ?? '', id, { cron: '0 0 1 1 *' });

    await Bun.sleep(100);

    return { retimed: update };
  });

  await retimed;

  const { tasks } = (await call(headers, 'GET', '/schedules')).body;

  expect([paused.body.task.nextRunAt, tasks[0].nextRunAt]).toEqual([
    null,
    `${new Date().getUTCFullYear() + 1}-01-01T00:00:00.000Z`,
  ]);
});

test('a task carries on in a private chat once its chat is shared', async () => {
  const headers = await signIn();

  const { id } = await ask(headers, 'approved');

  const shared = await call(headers, 'PUT', `/conversations/${id}/people`, {
    people: [(await person()).id],
  });

  const [created] = (await call(headers, 'GET', '/schedules')).body.tasks;

  await call(headers, 'POST', `/schedules/${created.id}/run`);

  const chats = await db
    .select({
      id: schema.conversation.id,
      sharedAt: schema.conversation.sharedAt,
    })
    .from(schema.scheduledTask)
    .innerJoin(
      schema.conversation,
      eq(schema.conversation.id, schema.scheduledTask.conversationId)
    )
    .where(eq(schema.scheduledTask.id, created.id));

  await settle(chats[0]?.id);

  expect({
    chats: chats.map((ran) => ({ ...ran, moved: ran.id !== id })),
    shared: shared.status,
  }).toEqual({
    chats: [{ id: expect.any(Number), moved: true, sharedAt: null }],
    shared: 204,
  });
});

test('running a task with no provider asks for one', async () => {
  const headers = await signIn();

  await ask(headers, 'approved');

  const [created] = (await call(headers, 'GET', '/schedules')).body.tasks;

  await db
    .update(schema.scheduledTask)
    .set({ conversationId: null })
    .where(eq(schema.scheduledTask.id, created.id));

  spyOn(models, 'getAvailable').mockResolvedValue([]);

  expect(await call(headers, 'POST', `/schedules/${created.id}/run`)).toEqual({
    body: { error: 'Add a provider in settings to start chatting' },
    status: 400,
  });
});

test('a task that could not start says why until it next runs', async () => {
  const headers = await signIn();

  const { id } = await ask(headers, 'approved');

  const [created] = (await call(headers, 'GET', '/schedules')).body.tasks;

  const lastError = async () =>
    (await call(headers, 'GET', '/schedules')).body.tasks[0].lastError;

  async function miss(conversationId: ConversationId | null) {
    await db
      .update(schema.scheduledTask)
      .set({ conversationId, nextRunAt: new Date('2026-01-01T00:00:00Z') })
      .where(eq(schema.scheduledTask.id, created.id));

    await runDueTasks(new Date('2026-01-01T00:05:00Z'));

    return lastError();
  }

  const before = await lastError();

  spyOn(models, 'getAvailable').mockResolvedValueOnce([]);

  const provider = await miss(null);

  const conversation = spyOn(harness(), 'conversation');

  conversation.mockRejectedValueOnce(new Error('foo'));

  const waiting = await miss(id);

  await db
    .update(schema.scheduledRun)
    .set({ startedAt: new Date(Date.now() - 5 * 60_000) })
    .where(eq(schema.scheduledRun.taskId, created.id));

  conversation.mockRejectedValueOnce(new Error('foo'));

  const unexpected = await miss(id);

  await call(headers, 'POST', `/schedules/${created.id}/run`);

  const ran = await lastError();

  await settle(id);

  const provided = 'Add a provider in settings to start chatting';

  expect({ before, provider, ran, unexpected, waiting }).toEqual({
    before: null,
    provider: provided,
    ran: null,
    unexpected: 'Something went wrong',
    waiting: provided,
  });
});

test('a run that hits a passing problem is tried again, however late it starts', async () => {
  const headers = await signIn();

  const { id } = await ask(headers, 'approved');

  await db
    .update(schema.scheduledTask)
    .set({ nextRunAt: new Date('2026-01-01T00:00:00Z') })
    .where(eq(schema.scheduledTask.conversationId, id));

  spyOn(harness(), 'conversation').mockRejectedValueOnce(new Error('foo'));

  await runDueTasks(new Date('2026-01-01T00:10:00Z'));
  await runDueTasks(new Date('2026-01-01T00:10:30Z'));
  await settle(id);

  const [{ id: taskId, lastError, lastRunAt }] = (
    await call(headers, 'GET', '/schedules')
  ).body.tasks;

  const { runs } = (await call(headers, 'GET', `/schedules/${taskId}/runs`))
    .body;

  expect({
    lastError,
    lastRunAt,
    runs: runs.map(({ status }: { status: string }) => status),
  }).toEqual({
    lastError: null,
    lastRunAt: '2026-01-01T00:10:30.000Z',
    runs: ['done'],
  });
});

test('a due task paused behind another does not run', async () => {
  const headers = await signIn();

  const { id } = await ask(headers, 'approved');

  await ask(headers, 'approved');

  const ownerId = (await conversationOwner(id)) ?? '';

  const owned = eq(schema.scheduledTask.ownerId, ownerId);

  const due = await db
    .update(schema.scheduledTask)
    .set({ nextRunAt: new Date('2026-01-01T00:00:00Z') })
    .where(owned)
    .returning();

  spyOn(harness(), 'conversation').mockImplementationOnce(async () => {
    for (const row of due) {
      await updateTask(ownerId, row.id, { enabled: false });
    }

    throw new Error('foo');
  });

  await runDueTasks(new Date('2026-01-01T00:00:30Z'));
  await settle();

  const runs = await db
    .select({ status: schema.scheduledRun.status })
    .from(schema.scheduledRun)
    .where(eq(schema.scheduledRun.ownerId, ownerId));

  expect(runs).toEqual([{ status: 'skipped' }]);
});

test('a task that can’t be scheduled does not hold up the others', async () => {
  const headers = await signIn();

  const { id } = await ask(headers, 'approved');

  await db.insert(schema.scheduledTask).values({
    ...task,
    cron: 'foo',
    nextRunAt: new Date('2025-12-31T00:00:00Z'),
    ownerId: (await conversationOwner(id)) ?? '',
  });

  onTestFinished(async () => {
    await db
      .delete(schema.scheduledTask)
      .where(eq(schema.scheduledTask.cron, 'foo'));
  });

  await fire(headers, id, 1);

  const [stored] = await db
    .select({ lastRunAt: schema.scheduledTask.lastRunAt })
    .from(schema.scheduledTask)
    .where(eq(schema.scheduledTask.conversationId, id));

  await settle();

  expect(stored?.lastRunAt).toEqual(new Date(Date.UTC(2026, 0, 1, 1)));
});

test('a task says why its last run failed until the chat moves on', async () => {
  const headers = await signIn();

  const { id } = await ask(headers, 'approved');

  const [created] = (await call(headers, 'GET', '/schedules')).body.tasks;

  async function failure(
    path: string,
    body: object,
    ...steps: FauxResponseStep[]
  ) {
    script(...steps);

    await call(headers, 'POST', path, body);

    await settle(id);

    return (await call(headers, 'GET', '/schedules')).body.tasks[0].failure;
  }

  const run = `/schedules/${created.id}/run`;

  const broken = fauxAssistantMessage('', {
    errorMessage: 'foo',
    stopReason: 'error',
  });

  expect([
    created.failure,
    await failure(run, {}, broken),
    await failure(`/conversations/${id}/retry`, {}, broken),
    await failure(`/conversations/${id}/retry`, {}),
    await failure(
      run,
      {},
      fauxAssistantMessage('foo', { stopReason: 'length' })
    ),
    await failure(`/conversations/${id}/messages`, { content: 'qux' }, broken),
    await failure(run, {}, async (_context, options) => {
      const stopped = Promise.withResolvers<void>();

      options?.signal?.addEventListener('abort', () => stopped.resolve());

      const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

      void conversation?.abort(BACKGROUND_CONTEXT);

      await stopped.promise;

      return broken;
    }),
  ]).toEqual([
    null,
    'model_error',
    'model_error',
    null,
    'length_limit',
    null,
    null,
  ]);
});

test('changing what a task does keeps why its last run failed', async () => {
  const headers = await signIn();

  const { id } = await ask(headers, 'approved');

  const [created] = (await call(headers, 'GET', '/schedules')).body.tasks;

  script(
    fauxAssistantMessage('', { errorMessage: 'foo', stopReason: 'error' })
  );

  await call(headers, 'POST', `/schedules/${created.id}/run`);
  await settle(id);

  await call(headers, 'PATCH', `/schedules/${created.id}`, { prompt: 'baz' });

  expect((await call(headers, 'GET', '/schedules')).body.tasks[0].failure).toBe(
    'model_error'
  );
});

test('a task says whether its chat is running', async () => {
  const headers = await signIn();

  await ask(headers, 'approved');

  const [created] = (await call(headers, 'GET', '/schedules')).body.tasks;

  await pretendRunning(created.conversationId);

  const { tasks } = (await call(headers, 'GET', '/schedules')).body;

  expect({
    before: created.running,
    during: tasks.map(({ id, running }: { id: number; running: boolean }) => ({
      id,
      running,
    })),
  }).toEqual({ before: false, during: [{ id: created.id, running: true }] });
});

test('a run that was sent before a crash is not sent again', async () => {
  const headers = await signIn();

  const { id } = await ask(headers, 'approved');

  const due = async () => {
    await db
      .update(schema.scheduledTask)
      .set({ nextRunAt: new Date('2026-01-01T00:00:00Z') })
      .where(eq(schema.scheduledTask.conversationId, id));

    await runDueTasks(new Date('2026-01-01T00:00:30Z'));
    await settle(id);
  };

  await due();
  await due();

  expect(
    (await entries(headers, id)).flatMap(({ data, kind }) =>
      kind === 'lab.message' ? [data] : []
    )
  ).toEqual([
    { files: [], text: 'foo' },
    {
      files: [],
      scheduled: { run: expect.any(Number), task: expect.any(Number) },
      text: 'bar',
    },
  ]);
});

async function question(id: ConversationId) {
  const asked = async () =>
    (await harness().snapshot(QuestionsDoc, id, BACKGROUND_CONTEXT))?.asked
      ?.qux;

  while (!(await asked())) {
    await Bun.sleep(10);
  }
}

async function fire(headers: Headers, id: ConversationId, day: number) {
  await db
    .update(schema.scheduledTask)
    .set({ nextRunAt: new Date(Date.UTC(2026, 0, day)) })
    .where(eq(schema.scheduledTask.conversationId, id));

  await runDueTasks(new Date(Date.UTC(2026, 0, day, 1)));

  return (await call(headers, 'GET', '/schedules')).body.tasks[0].lastError;
}

test('runs do not pile up behind a question', async () => {
  const headers = await signIn();

  const { id } = await ask(headers, 'approved');

  script(
    toolCall('ask_user', { options: ['foo', 'bar'], question: 'baz' }, 'qux'),
    fauxAssistantMessage('foo'),
    fauxAssistantMessage('foo')
  );

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'baz',
  });

  await question(id);

  const errors = [await fire(headers, id, 1), await fire(headers, id, 2)];

  await call(headers, 'POST', `/conversations/${id}/answers`, {
    answer: 'foo',
    callId: 'qux',
  });

  await settle(id);

  expect(errors).toEqual([
    null,
    'Skipped because the last run is still waiting',
  ]);
});

test('a run that was still waiting before a crash is not skipped', async () => {
  const headers = await signIn();

  const { id } = await ask(headers, 'approved');

  script(
    toolCall('ask_user', { options: ['foo', 'bar'], question: 'baz' }, 'qux'),
    fauxAssistantMessage('foo'),
    fauxAssistantMessage('bob')
  );

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'baz',
  });

  await question(id);

  const errors = [await fire(headers, id, 1), await fire(headers, id, 1)];

  await call(headers, 'POST', `/conversations/${id}/answers`, {
    answer: 'foo',
    callId: 'qux',
  });

  await settle(id);

  const [{ id: taskId }] = (await call(headers, 'GET', '/schedules')).body
    .tasks;

  const { runs } = (await call(headers, 'GET', `/schedules/${taskId}/runs`))
    .body;

  expect({
    errors,
    runs: runs.map(({ status, text }: { status: string; text: string }) => [
      status,
      text,
    ]),
  }).toEqual({ errors: [null, null], runs: [['done', 'bob']] });
});

test('only a run that was never sent before a crash is given up', async () => {
  const headers = await signIn();

  const { id } = await ask(headers, 'approved');

  script(
    toolCall('ask_user', { options: ['foo', 'bar'], question: 'baz' }, 'qux'),
    fauxAssistantMessage('foo'),
    fauxAssistantMessage('foo')
  );

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'baz',
  });

  await untilAsked(headers, id, 'qux');

  await fire(headers, id, 1);

  const [{ id: taskId }] = (await call(headers, 'GET', '/schedules')).body
    .tasks;

  await db.insert(schema.scheduledRun).values({
    conversationId: id,
    ownerId: await idOf(headers),
    quiet: false,
    reported: true,
    requestId: crypto.randomUUID(),
    startedAt: new Date(Date.now() - 1_000),
    taskId,
  });

  await call(headers, 'PATCH', `/schedules/${taskId}`, { enabled: false });

  await startScheduler()();

  const { runs } = (await call(headers, 'GET', `/schedules/${taskId}/runs`))
    .body;

  await respond(headers, id, 'qux', 'foo');

  await settle(id);

  expect(
    runs.map(({ status, text }: { status: string; text: string | null }) => [
      status,
      text,
    ])
  ).toEqual([
    ['skipped', 'Lab stopped before this run could start'],
    ['running', null],
  ]);
});

test('runs that are sent while Lab gives up on old ones still finish', async () => {
  const headers = await signIn();

  const { id } = await ask(headers, 'approved');

  const [{ id: taskId }] = (await call(headers, 'GET', '/schedules')).body
    .tasks;

  await call(headers, 'PATCH', `/schedules/${taskId}`, { enabled: false });

  const ownerId = await idOf(headers);

  const keys = ['foo', 'bar', 'baz', 'qux'];

  await db.insert(schema.scheduledRun).values(
    keys.map((key) => ({
      conversationId: id,
      ownerId,
      quiet: false,
      reported: true,
      requestId: runRequest(taskId, key),
      startedAt: new Date(Date.now() - 1_000),
      taskId,
    }))
  );

  script(...keys.map((key) => fauxAssistantMessage(key)));

  const stop = startScheduler();

  await Promise.all(keys.map((key) => runNow(ownerId, taskId, key)));
  await stop();
  await settle(id);

  const { runs } = (await call(headers, 'GET', `/schedules/${taskId}/runs`))
    .body;

  expect(runs.map(({ status }: { status: string }) => status)).toEqual(
    keys.map(() => 'done')
  );
});

async function loseChat(headers: Headers) {
  const [{ id }] = (await call(headers, 'GET', '/schedules')).body.tasks;

  await db
    .update(schema.scheduledTask)
    .set({ conversationId: null, nextRunAt: new Date('2026-01-01T00:00:00Z') })
    .where(eq(schema.scheduledTask.id, id));

  await db
    .update(schema.scheduledRun)
    .set({ conversationId: null })
    .where(eq(schema.scheduledRun.taskId, id));

  return id;
}

async function chatCount(headers: Headers) {
  await settle();

  return (await call(headers, 'GET', '/conversations')).body.conversations
    .length;
}

test('a run that started a chat before a crash carries on in it', async () => {
  const headers = await signIn();

  await ask(headers, 'approved');

  const now = new Date('2026-01-01T00:00:30Z');

  await loseChat(headers);
  await runDueTasks(now);

  await loseChat(headers);
  await runDueTasks(now);

  expect(await chatCount(headers)).toBe(2);
});

test('runs that overlap share one new chat', async () => {
  const headers = await signIn();

  await ask(headers, 'approved');

  const id = await loseChat(headers);

  await Promise.all([
    runDueTasks(new Date('2026-01-01T00:00:30Z')),
    call(headers, 'POST', `/schedules/${id}/run`),
  ]);

  expect(await chatCount(headers)).toBe(2);
});

test('a run tried again in a chat another run started still finishes', async () => {
  const headers = await signIn();

  await ask(headers, 'approved');

  const id = await loseChat(headers);

  spyOn(harness(), 'createConversation').mockRejectedValueOnce(
    new Error('foo')
  );

  await runDueTasks(new Date('2026-01-01T00:00:30Z'));
  await call(headers, 'POST', `/schedules/${id}/run`);
  await runDueTasks(new Date('2026-01-01T00:01:00Z'));
  await settle();

  const { runs } = (await call(headers, 'GET', `/schedules/${id}/runs`)).body;

  expect(runs.map(({ status }: { status: string }) => status)).toEqual([
    'done',
    'done',
  ]);
});

test('stopping an answer does not hand back a scheduled prompt', async () => {
  const headers = await signIn();

  const { id } = await ask(headers, 'approved');

  script(
    toolCall('ask_user', { options: ['foo', 'bar'], question: 'baz' }, 'qux')
  );

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'baz',
  });

  await question(id);

  await fire(headers, id, 1);

  expect(await call(headers, 'POST', `/conversations/${id}/abort`)).toEqual({
    body: { withdrawn: [] },
    status: 200,
  });
});

test('a run left behind by a failed answer does not hold up the next', async () => {
  const headers = await signIn();

  const { id } = await ask(headers, 'approved');

  script(
    toolCall('ask_user', { options: ['foo', 'bar'], question: 'baz' }, 'qux'),
    fauxAssistantMessage('', { errorMessage: 'foo', stopReason: 'error' })
  );

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'baz',
  });

  await question(id);

  const first = await fire(headers, id, 1);

  await call(headers, 'POST', `/conversations/${id}/answers`, {
    answer: 'foo',
    callId: 'qux',
  });

  await settle(id);

  const second = await fire(headers, id, 2);

  await settle(id);

  expect({
    errors: [first, second],
    messages: (await entries(headers, id)).flatMap(({ data, kind }) =>
      kind === 'lab.message' ? [(data as { text: string }).text] : []
    ),
  }).toEqual({ errors: [null, null], messages: ['foo', 'baz', 'bar', 'bar'] });
});

test('commands list past runs, and say when they weren’t kept', async () => {
  const headers = await signIn();

  await ask(headers, 'approved');

  const [{ id }] = (await call(headers, 'GET', '/schedules')).body.tasks;

  script(fauxAssistantMessage('foo'));

  await call(headers, 'POST', `/schedules/${id}/run`, {
    requestId: crypto.randomUUID(),
  });

  await settle();

  const list = async () =>
    saying(headers)('schedule_runs', 'GET', `/schedules/${id}/runs`);

  const kept = await list();

  await db
    .delete(schema.scheduledRun)
    .where(eq(schema.scheduledRun.taskId, id));

  expect([
    kept?.split('\n').map((line: string) => line.split(/ {2,}/).slice(1)),
    await list(),
  ]).toEqual([[['Result'], ['Done', 'foo']], 'Earlier runs weren’t kept']);
});

test('Lab lists past runs, with answers only when it can look at other chats', async () => {
  const headers = await signIn();

  await ask(headers, 'approved');

  const [{ id }] = (await call(headers, 'GET', '/schedules')).body.tasks;

  script(fauxAssistantMessage('foo'));

  await call(headers, 'POST', `/schedules/${id}/run`, {
    requestId: crypto.randomUUID(),
  });

  await settle();

  const look = async (referenceChats: boolean) => {
    await call(headers, 'PATCH', '/memory', { referenceChats });

    script(
      toolCall('schedule_runs', { id }),
      toolCall('schedule_runs', { id: 1_000_000 }),
      fauxAssistantMessage('bar')
    );

    const outputs = await toolOutputs(
      headers,
      await chat(headers, { content: 'baz' })
    );

    return outputs.map((output) =>
      output.replace(/^\[\d+\] \d{4}-\d{2}-\d{2}/, '[run] date')
    );
  };

  expect({ off: await look(false), on: await look(true) }).toEqual({
    off: [
      '[run] date, done\n\n[Answers are left out because referencing other chats is turned off in Settings → Memory.]',
      'Scheduled task not found',
    ],
    on: ['[run] date, done: foo', 'Scheduled task not found'],
  });
});

test('Lab runs a task now only once you approve', async () => {
  const headers = await signIn();

  const { id } = await ask(headers, 'approved');

  const [created] = (await call(headers, 'GET', '/schedules')).body.tasks;

  const start = async (answer: string, ...replies: FauxResponseStep[]) => {
    script(
      toolCall('schedule_run', { id: created.id }, 'qux'),
      fauxAssistantMessage('baz'),
      ...replies
    );

    const asked = await answered(headers, [['qux', answer]]);

    const { runs } = (
      await call(headers, 'GET', `/schedules/${created.id}/runs`)
    ).body;

    return {
      asked,
      outputs: await toolOutputs(headers, asked),
      runs: runs.length,
    };
  };

  const denied = await start('denied');
  const approved = await start('approved', fauxAssistantMessage('bob'));

  await settle(id);

  await call(headers, 'DELETE', `/conversations/${id}`);

  const trashed = await start('approved');

  expect([
    denied,
    approved,
    trashed,
    await toolDetails(headers, denied.asked),
    await toolDetails(headers, trashed.asked),
  ]).toEqual([
    {
      asked: denied.asked,
      outputs: ['The user declined to run this task now.'],
      runs: 0,
    },
    {
      asked: approved.asked,
      outputs: [
        `Started [${created.id}] foo: Every day at 9am (0 9 * * *, UTC, next run ${created.nextRunAt}).`,
      ],
      runs: 1,
    },
    {
      asked: trashed.asked,
      outputs: ['This task’s chat is in the Trash'],
      runs: 2,
    },
    [
      {
        approval: {
          action: 'Run the “foo” scheduled task now',
          decision: 'denied',
          summary: ['bar'],
        },
      },
    ],
    [
      {
        approval: {
          action: 'Run the “foo” scheduled task now',
          decision: 'approved',
          summary: ['bar'],
        },
        error: {
          issues: [],
          kind: 'failed',
          message: 'This task’s chat is in the Trash',
        },
      },
    ],
  ]);
});

test('a quiet task reports its first run, changes, and the first of several failures', async () => {
  const headers = await signIn();

  const { id } = await ask(headers, 'approved', true);

  const unchanged = fauxAssistantMessage(
    [
      { text: 'quuz', type: 'text' },
      fauxToolCall('schedule_unchanged', { note: 'corge' }),
    ],
    { stopReason: 'toolUse' }
  );

  const hasty = fauxAssistantMessage(
    [
      fauxToolCall('schedule_unchanged', { note: 'corge' }),
      fauxToolCall('trash_list', {}),
    ],
    { stopReason: 'toolUse' }
  );

  const broken = fauxAssistantMessage('', {
    errorMessage: '402',
    stopReason: 'error',
  });

  async function news(day: number, ...steps: FauxResponseStep[]) {
    script(...steps);

    await fire(headers, id, day);
    await settle(id);

    const { chats } = (await call(headers, 'GET', '/conversations/unread'))
      .body;

    return chats.map(
      ({ failure, preview }: { failure: string | null; preview: string }) =>
        failure ?? preview
    );
  }

  async function read<T>(value: Promise<T>) {
    const result = await value;

    await call(headers, 'POST', `/conversations/${id}/read`);

    return result;
  }

  const busy = [
    ...Array.from({ length: 26 }, () => toolCall('trash_list', {})),
    unchanged,
  ];

  const told = [
    await read(news(-7, unchanged, fauxAssistantMessage('qux'))),
    await read(news(-6, hasty, fauxAssistantMessage('grault'))),
    await read(news(-5, ...busy)),
    await read(news(-4, unchanged)),
    await read(news(-3, broken)),
    await read(news(-2, broken)),
    await news(-1, fauxAssistantMessage('quux')),
    await news(0, unchanged),
  ];

  const [{ id: taskId, latestEntryId, quiet, unread }] = (
    await call(headers, 'GET', '/schedules')
  ).body.tasks;

  const { next, runs } = (
    await call(headers, 'GET', `/schedules/${taskId}/runs`)
  ).body;

  const [latest] = runs.filter(({ text }: { text: string }) => text === 'quux');

  const run = {
    entryId: expect.any(Number),
    id: expect.any(Number),
    quiet: true,
    startedAt: expect.any(String),
    unread: false,
  };

  expect({ latestEntryId, next, quiet, runs, told, unread }).toEqual({
    latestEntryId: latest?.entryId,
    next: null,
    quiet: true,
    runs: [
      { ...run, status: 'quiet', text: 'corge' },
      { ...run, status: 'done', text: 'quux', unread: true },
      { ...run, status: 'failed', text: 'low_balance' },
      { ...run, status: 'failed', text: 'low_balance' },
      { ...run, status: 'quiet', text: 'corge' },
      { ...run, status: 'quiet', text: 'corge' },
      { ...run, status: 'done', text: 'grault' },
      { ...run, quiet: false, status: 'done', text: 'qux' },
    ],
    told: [
      ['qux'],
      ['grault'],
      [],
      [],
      ['low_balance'],
      [],
      ['quux'],
      ['quux'],
    ],
    unread: true,
  });
});

test('a run sees the last answers of earlier runs, not the work behind them', async () => {
  const headers = await signIn();

  const { id } = await ask(headers, 'approved', true);

  let heard: string[] = [];

  function hear(answer: string) {
    return ({ messages }: { messages: Message[] }) => {
      heard = messages.flatMap(({ content, role }) =>
        role === 'system' || role === 'toolResult'
          ? role
          : `${role} ${[content]
              .flat()
              .map((part) => {
                if (typeof part === 'string') {
                  return part.split('\n').at(-1);
                }

                return part.type === 'text' ? part.text : part.type;
              })
              .join(' ')}`
      );

      return fauxAssistantMessage(answer);
    };
  }

  async function run(day: number, ...steps: FauxResponseStep[]) {
    script(toolCall('trash_list', {}), ...steps);

    await fire(headers, id, day);
    await settle(id);
  }

  async function say(content: string, answer: string) {
    script(toolCall('trash_list', {}), hear(answer));

    await call(headers, 'POST', `/conversations/${id}/messages`, { content });
    await settle(id);

    return heard.filter((message) => message !== 'system');
  }

  const long = 'two'.repeat(20_000);

  await run(-5, hear('one'));
  await run(-4, hear(long));
  await say('shorter', 'sure');
  await run(-3, hear('three'));
  await run(-2, hear('four'));

  await run(
    -1,
    fauxAssistantMessage(
      [
        { text: 'same', type: 'text' },
        fauxToolCall('schedule_unchanged', { note: 'same' }),
      ],
      { stopReason: 'toolUse' }
    )
  );

  await run(0, hear('five'));

  const ran = heard.filter((message) => message !== 'system');

  const work = ['assistant toolCall', 'toolResult'];

  const before = [
    'user foo',
    ...work,
    'assistant baz',
    'user bar',
    `assistant ${long}`,
    'user shorter',
    ...work,
    'assistant sure',
    'user bar',
    'assistant three',
    'user bar',
    'assistant four',
    'user bar',
    ...work,
  ];

  expect({ asked: await say('why', 'because'), ran }).toEqual({
    asked: [...before, 'assistant five', 'user why', ...work],
    ran: before,
  });
});

test('deleting a quiet task does not turn its silent runs into news', async () => {
  const headers = await signIn();

  const { id } = await ask(headers, 'approved', true);

  const [{ id: taskId }] = (await call(headers, 'GET', '/schedules')).body
    .tasks;

  await fire(headers, id, -1);
  await settle(id);
  await call(headers, 'POST', `/conversations/${id}/read`);

  script(toolCall('schedule_unchanged', { note: 'foo' }));

  await fire(headers, id, 0);
  await settle(id);

  await call(headers, 'DELETE', `/schedules/${taskId}`);
  await project(id);

  expect(
    (await call(headers, 'GET', '/conversations/unread')).body.chats
  ).toEqual([]);
});

test('a run that failed in a way Lab no longer knows still says it failed', async () => {
  const headers = await signIn();

  const { id } = await ask(headers, 'approved');

  await fire(headers, id, 1);
  await settle(id);

  const [{ id: taskId }] = (await call(headers, 'GET', '/schedules')).body
    .tasks;

  await db
    .update(schema.scheduledRun)
    .set({ reason: 'foo', status: 'failed' })
    .where(eq(schema.scheduledRun.taskId, taskId));

  const { runs } = (await call(headers, 'GET', `/schedules/${taskId}/runs`))
    .body;

  expect(
    runs.map(({ status, text }: { status: string; text: string }) => [
      status,
      text,
    ])
  ).toEqual([['failed', 'faulted']]);
});

test('a run you start answers you, and a run that could not start says why', async () => {
  const headers = await signIn();

  const { id } = await ask(headers, 'approved', true);

  const [{ id: taskId }] = (await call(headers, 'GET', '/schedules')).body
    .tasks;

  const start = () => call(headers, 'POST', `/schedules/${taskId}/run`);

  await start();
  await settle(id);

  script(
    toolCall('schedule_unchanged', { note: 'foo' }),
    fauxAssistantMessage('qux')
  );

  await start();
  await settle(id);

  await call(headers, 'DELETE', `/conversations/${id}`);
  await start();

  const [{ trashedChatId }] = (await call(headers, 'GET', '/schedules')).body
    .tasks;

  const { runs } = (await call(headers, 'GET', `/schedules/${taskId}/runs`))
    .body;

  expect({
    runs: runs.map(({ status, text }: { status: string; text: string }) => [
      status,
      text,
    ]),
    trashedChatId,
  }).toEqual({
    runs: [
      ['skipped', 'This task’s chat is in the Trash'],
      ['done', 'qux'],
      ['done', 'foo'],
    ],
    trashedChatId: id,
  });
});

test('telling you only about changes is part of what you approve', async () => {
  const headers = await signIn();

  const { id } = await ask(headers, 'approved', true);

  const [{ id: taskId }] = (await call(headers, 'GET', '/schedules')).body
    .tasks;

  script(
    toolCall('schedule_update', { id: taskId, quiet: false }, 'foo'),
    fauxAssistantMessage('baz')
  );

  const changing = await answered(headers, [['foo', 'denied']]);

  const { body } = await call(headers, 'PATCH', `/schedules/${taskId}`, {
    quiet: false,
  });

  const summaries = [
    ...(await toolDetails(headers, id)),
    ...(await toolDetails(headers, changing)),
  ].map(
    (detail) =>
      z.object({ approval: z.object({ summary: z.unknown() }) }).parse(detail)
        .approval.summary
  );

  expect({ quiet: body.task.quiet, summaries }).toEqual({
    quiet: false,
    summaries: [
      [
        'Every day at 9:00 AM, UTC',
        'Tells you only when something changes',
        'bar',
      ],
      ['Tells you about every run'],
    ],
  });
});

test('a task runs on its own computer, not its chat’s', async () => {
  const headers = await signIn();

  await share(headers);

  await connect(headers, () => [{ exitCode: 0 }]);

  useSandboxProvider(memoryProvider());

  onTestFinished(() => useSandboxProvider(undefined));

  script(
    toolCall('schedule_create', { ...task, computer: 'mac' }, 'foo'),
    fauxAssistantMessage('baz')
  );

  const id = await answered(headers, [['foo', 'approved']]);

  const [{ id: taskId }] = (await call(headers, 'GET', '/schedules')).body
    .tasks;

  script(
    toolCall('sandbox_exec', { command: 'foo' }),
    toolCall('computer_move', { reason: 'foo', to: 'cloud' }),
    fauxAssistantMessage('baz')
  );

  await call(headers, 'POST', `/schedules/${taskId}/run`);

  await settle(id);

  const [approval, run] = await toolDetails(headers, id);

  expect({
    computer: z.object({ computer: z.string() }).parse(run).computer,
    moved: (await toolOutputs(headers, id))[2],
    summary: z
      .object({ approval: z.object({ summary: z.unknown() }) })
      .parse(approval).approval.summary,
  }).toEqual({
    computer: 'mac',
    moved:
      'A scheduled task stays on the computer it is set to. The user can ask for that to change.',
    summary: [
      'Every day at 9:00 AM, UTC',
      'Runs on your Mac, while the Lab app is open on it',
      'bar',
    ],
  });
});

test('Lab is told when each message was sent, without changing what it was told before', async () => {
  const heard: Message[][] = [];

  function hear(at: string, answer: AssistantMessage) {
    return ({ messages }: { messages: Message[] }) => {
      heard.push(messages.filter(({ role }) => role === 'user'));
      setSystemTime(new Date(at));

      return answer;
    };
  }

  try {
    setSystemTime(new Date('2030-01-01T12:00:00Z'));

    const headers = await signIn();

    await call(headers, 'PUT', '/schedules/timezone', {
      timezone: 'Pacific/Kiritimati',
    });

    script(
      hear('2030-01-01T12:05:00Z', toolCall('schedule_list', {})),
      hear('2030-01-01T12:10:00Z', fauxAssistantMessage('foo')),
      hear('2030-01-01T12:15:00Z', fauxAssistantMessage('bar'))
    );

    prompts.length = 0;

    const id = await chat(headers, { content: 'foo' });

    await call(headers, 'POST', `/conversations/${id}/messages`, {
      attachments: [
        {
          data: 'Zm9v',
          mimeType: 'image/png',
          name: 'foo.png',
          type: 'image',
        },
      ],
      content: 'bar',
    });

    await settle(id);

    const first = '<sent>Wednesday, January 2, 2030 at 2:00 AM</sent>\nfoo';

    expect(
      heard.map((messages) => messages.map(({ content }) => content))
    ).toEqual([
      [first],
      [first],
      [
        first,
        [
          {
            text: '<sent>Wednesday, January 2, 2030 at 2:10 AM</sent>',
            type: 'text',
          },
          { text: 'bar', type: 'text' },
          { data: 'Zm9v', mimeType: 'image/png', type: 'image' },
        ],
      ],
    ]);

    expect(new Set(prompts.map((prompt) => JSON.stringify(prompt))).size).toBe(
      1
    );
  } finally {
    setSystemTime();
  }
});

test('commands get an answer to read, and everyone else gets JSON', async () => {
  const headers = await signIn();

  await ask(headers, 'approved');

  const [{ id }] = (await call(headers, 'GET', '/schedules')).body.tasks;

  await db
    .update(schema.scheduledTask)
    .set({ nextRunAt: new Date('2026-01-02T15:04:05Z') })
    .where(eq(schema.scheduledTask.id, id));

  const say = saying(headers);

  const path = `/schedules/${id}`;

  expect([
    await say('schedule_list', 'GET', '/schedules'),
    await say('schedule_rename', 'PATCH', path, { title: 'bar' }),
    await say('schedule_pause', 'PATCH', path, { enabled: false }),
    await say('schedule_list', 'GET', '/schedules'),
    await say('schedule_resume', 'PATCH', path, { enabled: true }),
    JSON.parse(await say('foo', 'PATCH', path, {})).task.title,
    await say('schedule_runs', 'GET', `${path}/runs`),
    await say('schedule_delete', 'DELETE', path),
    await say('schedule_delete', 'DELETE', path),
    await say('schedule_list', 'GET', '/schedules'),
    await say('schedule_create', 'POST', '/schedules', {
      cron: '2126-01-31T09:00',
      prompt: 'bar',
      title: 'foo',
    }),
  ]).toEqual([
    table(
      ['Task', 'Title', 'When', 'Next'],
      [[String(id), 'foo', task.description, 'Jan 2, 2026, 3:04 PM']],
      ''
    ),
    `Renamed task ${id} to bar`,
    'Paused bar',
    table(
      ['Task', 'Title', 'When', 'Next'],
      [[String(id), 'bar', task.description, 'Paused']],
      ''
    ),
    'Resumed bar',
    'bar',
    'It hasn’t run yet',
    'Deleted the task',
    '{"error":"Scheduled task not found"}',
    'No scheduled tasks yet',
    expect.stringMatching(
      /^Scheduled foo as task \d+\. Next run: Jan 31, 2126, 9:00 AM$/
    ),
  ]);
});

test('a task made in a side chat tells you when it runs', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const side = await branch(headers, id, {
    content: 'bar',
    entryId: (await entries(headers, id)).at(-1)!.id,
    kind: 'side',
  });

  const ownerId = (await conversationOwner(side)) ?? '';

  const created = await createTask(
    { chatId: side, ownerId },
    {
      ...task,
      computer: null,
      quiet: false,
    }
  );

  await db
    .update(schema.conversation)
    .set({ readAt: new Date() })
    .where(eq(schema.conversation.id, side));

  await call(headers, 'POST', `/schedules/${created.id}/run`);
  await settle(side);

  const { body } = await call(headers, 'GET', '/conversations/unread');

  expect({
    asides: body.asides,
    scheduled: body.chats.find((item: { id: number }) => item.id === side)
      ?.scheduled,
  }).toEqual({ asides: [], scheduled: true });
});

test('people schedule a task, which gets a chat once it runs', async () => {
  const headers = await signIn();

  await call(headers, 'PUT', '/schedules/timezone', {
    timezone: 'Asia/Tokyo',
  });

  const schedule = (body: object) =>
    call(headers, 'POST', '/schedules', {
      prompt: 'bar',
      title: 'foo',
      ...body,
    });

  const once = await schedule({ cron: '2126-01-31T09:00' });

  const odd = await schedule({ cron: '1-5 9 * * *' });

  const { id } = once.body.task;

  script(fauxAssistantMessage('baz'));

  const chatOf = async () =>
    (await call(headers, 'GET', '/schedules')).body.tasks.find(
      (listed: { id: number }) => listed.id === id
    ).conversationId;

  const before = await chatOf();

  await call(headers, 'POST', `/schedules/${id}/run`);

  const chatId = await chatOf();

  await settle(chatId);

  expect({
    before,
    odd: odd.body.task.description,
    once: [once.status, once.body.task],
    past: await schedule({ cron: '2020-01-31T09:00' }),
    ran: (await call(headers, 'GET', `/conversations/${chatId}`)).status,
    unnamed: (await schedule({ cron: '0 9 * * *', title: ' ' })).status,
  }).toMatchObject({
    before: null,
    odd: 'On the schedule 1-5 9 * * *',
    once: [
      201,
      { nextRunAt: '2126-01-31T00:00:00.000Z', timezone: 'Asia/Tokyo' },
    ],
    past: {
      body: { error: 'Pick a time that hasn’t passed yet' },
      status: 400,
    },
    ran: 200,
    unnamed: 400,
  });
});

test('a task keeps the timezone you approved it in', async () => {
  const headers = await signIn();

  const live = (timezone: string) =>
    call(headers, 'PUT', '/schedules/timezone', { timezone });

  await live('Asia/Tokyo');

  const { timezone: _, ...fields } = task;

  script(
    toolCall('schedule_create', fields, 'foo'),
    fauxAssistantMessage('baz')
  );

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  await untilAsked(headers, body.id, 'foo');
  await live('America/New_York');
  await respond(headers, body.id, 'foo', 'approved');
  await settle(body.id);

  const [created] = (await call(headers, 'GET', '/schedules')).body.tasks;

  expect(created.timezone).toBe('Asia/Tokyo');
});
