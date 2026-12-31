import { schema } from '@lab/db';
import { Glob } from 'bun';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { join } from 'node:path';

import { agent, connect } from '../../test/agent';
import { signIn, signInAdmin } from '../../test/auth';
import { call, create } from '../../test/client';
import { db } from '../core/db';

const refused = {
  isError: true,
  text: 'This agent doesn’t have full control of Lab. The user can turn on “Can also make changes”, then “Full control”, for it in Lab, in Settings → Profile.',
};

async function newTask(headers: Headers) {
  const {
    body: { user },
  } = await call(headers, 'GET', '/auth/get-session');

  const [task] = await db
    .insert(schema.scheduledTask)
    .values({
      cron: '0 9 * * *',
      description: 'Every day at 9am',
      nextRunAt: new Date('2100-01-01'),
      ownerId: user.id,
      prompt: 'bar',
      timezone: 'UTC',
      title: 'foo',
    })
    .returning({ id: schema.scheduledTask.id });

  return task?.id ?? 0;
}

async function tasksOf(headers: Headers) {
  const { body } = await call(headers, 'GET', '/schedules');

  return body.tasks.map(
    ({ enabled, title }: { enabled: boolean; title: string }) => [
      title,
      enabled,
    ]
  );
}

test('an agent with full control does what its person can', async () => {
  const headers = await signIn();

  const id = await newTask(headers);

  const use = await agent(headers, { control: true });

  const steps = [];

  for (const [name, input] of [
    ['schedule_list', {}],
    ['schedule_update', { enabled: false, id, title: ' baz ' }],
    ['schedule_update', { id, title: ' ' }],
    ['schedule_delete', { id }],
    ['schedule_delete', { id }],
  ] as const) {
    const { isError, text } = await use(name, input);

    steps.push([isError, text.split(/[:(]/, 1)[0], await tasksOf(headers)]);
  }

  expect(steps).toEqual([
    [false, `[${id}] foo`, [['foo', true]]],
    [false, `Updated [${id}] baz`, [['baz', false]]],
    [true, 'MCP error -32602', [['baz', false]]],
    [false, `Deleted [${id}] baz`, []],
    [true, 'Scheduled task not found', []],
  ]);
});

test.each([{}, { changes: true }])(
  'an agent without full control can’t do any of it: %p',
  async (allowed) => {
    const headers = await signIn();

    const id = await newTask(headers);

    const use = await agent(headers, allowed);

    expect([
      await use('schedule_list'),
      await use('schedule_update', { id, title: 'bar' }),
      await use('schedule_delete', { id }),
      await use('schedule_run', { id }),
      await tasksOf(headers),
    ]).toEqual([refused, refused, refused, refused, [['foo', true]]]);
  }
);

test('full control reaches only what its person can', async () => {
  const other = await signIn();

  const id = await newTask(other);

  const use = await agent(await signIn(), { control: true });

  const missing = { isError: true, text: 'Scheduled task not found' };

  expect([
    await use('schedule_list'),
    await use('schedule_update', { id, title: 'bar' }),
    await use('schedule_run', { id }),
    await use('schedule_delete', { id }),
    await tasksOf(other),
  ]).toEqual([
    { isError: false, text: 'No scheduled tasks.' },
    missing,
    missing,
    missing,
    [['foo', true]],
  ]);
});

test('an admin’s agent can’t do costly things without end', async () => {
  const use = await agent(await signInAdmin(), { control: true });

  const runs = [];

  for (let i = 0; i <= 30; i++) {
    runs.push(await use('schedule_run', { id: 2_000_000_000 }));
  }

  expect([runs.at(0)?.text, runs.at(-1)?.text]).toEqual([
    'Scheduled task not found',
    expect.stringMatching(/^You’re doing that too often/),
  ]);
});

test('full control ends with permission to make changes', async () => {
  const headers = await signIn();

  const { saved } = await connect(headers);

  const id = saved.client?.client_id ?? '';

  const allow = async (permission: object) => {
    const { body } = await call(
      headers,
      'PUT',
      `/mcp/agents/${id}`,
      permission
    );

    return body.agents[0].control;
  };

  expect([
    await allow({ changes: true }),
    await allow({ changes: true, control: true }),
    await allow({ changes: true }),
    await allow({ changes: false }),
    await allow({ changes: true }),
    await allow({ changes: false, control: true }),
  ]).toEqual([false, true, true, false, false, false]);

  await db
    .update(schema.oauthConsent)
    .set({ changes: false, control: true })
    .where(eq(schema.oauthConsent.clientId, id));

  expect(await allow({ changes: true })).toBe(false);

  expect(
    await db
      .select({ control: schema.oauthConsent.control })
      .from(schema.oauthConsent)
      .where(eq(schema.oauthConsent.clientId, id))
  ).toEqual([{ control: false }]);
});

test('turning full control on or off leaves permission to make changes alone', async () => {
  const headers = await signIn();

  const { saved } = await connect(headers);

  const allow = async (permission: object) => {
    const path = `/mcp/agents/${saved.client?.client_id}`;

    const [{ changes, control }] = (
      await call(headers, 'PUT', path, permission)
    ).body.agents;

    return [changes, control];
  };

  expect([
    await allow({ control: true }),
    await allow({ changes: true }),
    await allow({ control: true }),
    await allow({ control: false }),
    await allow({ changes: false }),
    await allow({ control: false }),
  ]).toEqual([
    [false, false],
    [true, false],
    [true, true],
    [true, false],
    [false, false],
    [false, false],
  ]);
});

test('an agent is offered everything the app and Lab share', async () => {
  const shared = new Array<string>();

  const withheld = {
    schedule_create:
      'An agent would write the prompt, so its runs need the limits of the chats agents start',
  };

  for (const path of new Glob('*/actions.ts').scanSync(
    join(import.meta.dir, '..')
  )) {
    const defined: Record<string, unknown> = await import(`../${path}`);

    for (const value of Object.values(defined)) {
      if (
        typeof value === 'object' &&
        value &&
        'run' in value &&
        'name' in value
      ) {
        shared.push(String(value.name));
      }
    }
  }

  const { client, connected } = (await connect(await signIn())).open();

  await connected;

  const { tools } = await client.listTools();

  expect(shared.length).toBeGreaterThan(20);
  expect(tools.map(({ name }) => name)).toEqual(
    expect.arrayContaining(shared.filter((name) => !(name in withheld)))
  );
});

test('an agent with full control manages chats, projects, memories, skills and the Trash', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const ask = await agent(headers, { control: true });

  const said = async (name: string, input: Record<string, unknown> = {}) =>
    (await ask(name, input)).text;

  const project_id = Number(
    /\[(\d+)\]/.exec(await said('project_create', { name: 'foo' }))?.[1]
  );

  const [memory, skill] = [
    await said('remember', { project_id, text: 'bar' }),
    await said('skill_create', {
      description: 'bar',
      instructions: 'baz',
      name: 'qux',
    }),
  ].map((text) => /\[([0-9a-f]{8})\]/.exec(text)?.[1]);

  const item = { id, kind: 'conversation' };

  const steps = [];

  expect(await said('remember', { project: true, text: 'bar' })).toContain(
    'Unrecognized key: "project"'
  );

  for (const [name, input] of [
    ['memory_list', {}],
    ['memory_update', { id: memory, text: 'quux' }],
    ['skill_list', {}],
    ['skill_read', { id: skill }],
    ['chat_rename', { chat_id: id, title: 'baz' }],
    ['chat_move', { chat_id: id, project_id }],
    ['chat_delete', { chat_id: id }],
    ['trash_restore', item],
    ['chat_delete', { chat_id: id }],
    ['trash_purge', item],
    ['trash_list', {}],
    ['forget', { id: memory }],
    ['skill_delete', { id: skill }],
    ['memory_list', {}],
    ['skill_list', {}],
  ] as const) {
    steps.push((await said(name, input)).split('\n', 1)[0]);
  }

  expect(steps).toEqual([
    `[${memory}] bar (only in the project foo)`,
    `Updated [${memory}]: quux`,
    `[${skill}] qux: bar`,
    '# qux',
    `Renamed chat ${id} to "baz".`,
    `Moved chat ${id} into project ${project_id}.`,
    'Moved "baz" to the Trash.',
    `Restored conversation ${id}.`,
    'Moved "baz" to the Trash.',
    `Permanently deleted conversation ${id}.`,
    'The Trash is empty.',
    `Forgot [${memory}].`,
    `Deleted the skill [${skill}] qux.`,
    'No memories yet.',
    'No skills yet.',
  ]);
});

test('an agent with full control can’t change what a task does or when', async () => {
  const headers = await signIn();

  const id = await newTask(headers);

  const use = await agent(headers, { control: true });

  const changes = {
    computer: 'mac',
    cron: '* * * * *',
    description: 'baz',
    prompt: 'baz',
    timezone: 'UTC',
  };

  const refusals = [];

  for (const [name, value] of Object.entries(changes)) {
    const { text } = await use('schedule_update', { id, [name]: value });

    refusals.push(text.includes(`Unrecognized key: "${name}"`));
  }

  expect(refusals).toEqual([true, true, true, true, true]);
});

test('an agent reads a project’s instructions before it replaces them', async () => {
  const headers = await signIn();

  const { project } = (
    await call(headers, 'POST', '/projects', { name: 'foo' })
  ).body;

  const [use, other] = [
    await agent(headers, { control: true }),
    await agent(await signIn(), { control: true }),
  ];

  const { id } = project;

  const before = await use('project_read', { id });

  await use('project_update', { id, instructions: 'bar' });
  await call(headers, 'POST', `/projects/${id}/files`, {
    name: 'baz',
    text: 'qux',
  });

  const after = await use('project_read', { id });

  expect([
    before.text,
    after.text,
    await other('project_read', { id }),
  ]).toEqual([
    `[${id}] foo\n\nNo instructions.\n\nFiles: none`,
    expect.stringMatching(
      new RegExp(`^\\[${id}\\] foo\\n\\nbar\\n\\nFiles: \\[\\d+\\] baz$`)
    ),
    { isError: true, text: 'Project not found' },
  ]);
});
