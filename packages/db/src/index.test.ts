import { SQL } from 'bun';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { migrate } from 'drizzle-orm/bun-sql/migrator';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { applyMigrations, createDatabase } from '.';

const url = new URL(
  process.env.DATABASE_URL ?? 'postgres://lab:lab@127.0.0.1:5432/lab'
);

const admin = new SQL(url.href);

const database = `lab_migrations_${process.pid}`;

url.pathname = `/${database}`;

beforeAll(async () => {
  await admin.unsafe(`drop database if exists "${database}" with (force)`);
  await admin.unsafe(`create database "${database}"`);
});

afterAll(async () => {
  await admin.unsafe(`drop database if exists "${database}" with (force)`);
  await admin.close();
});

async function migrationsBefore(index: number) {
  const folder = await mkdtemp(join(tmpdir(), 'lab-migrations-'));

  await cp(fileURLToPath(new URL('../migrations', import.meta.url)), folder, {
    recursive: true,
  });

  const journal = Bun.file(join(folder, 'meta/_journal.json'));

  const { entries, ...rest } = await journal.json();

  await journal.write(
    JSON.stringify({ ...rest, entries: entries.slice(0, index) })
  );

  return folder;
}

function fill(sql: SQL, id: number) {
  return sql.unsafe(`
    insert into "user" (id, name, email, email_verified, created_at, updated_at)
      values
        ('foo${id}', 'foo', 'Foo${id}@bar.com', true, now(), now()),
        ('bar${id}', 'bar', 'bar${id}@bar.com', false, now(), now());
    insert into workspace_member (email) values ('foo${id}@bar.com')
      on conflict (email) do update set monthly_limit = 1;
    insert into workspace_member (email) values ('bar1@bar.com')
      on conflict (email) do update set monthly_limit = 1;
    insert into workspace (id, image_model) values (default, 'foo')
      on conflict (id) do update set image_model = 'bar';
    insert into provider_credential (provider_id, credential)
      values ('foo', 'foo')
      on conflict (provider_id) do update set credential = 'bar';
    insert into spend_budget (owner_id, monthly_limit) values ('foo1', 1)
      on conflict (owner_id) do update set monthly_limit = 2;
    insert into project (owner_id, name) values ('foo${id}', 'foo');
    insert into conversation (id, owner_id, project_id)
      values (${id}, 'foo${id}', ${id});
    insert into conversation_deletion (id, owner_id)
      values (${id + 10}, 'foo${id}'), (${id + 20}, null);
    insert into app
      (conversation_id, artifact_id, owner_id, entry_id, title, updated_at)
      values (${id}, 'foo', 'foo${id}', 1, 'foo', now());
    insert into artifact_pin
      (conversation_id, artifact_id, owner_id, project_id)
      values (${id}, 'foo', 'foo${id}', ${id});
    insert into connector (owner_id, name, url)
      values ('foo${id}', 'foo', 'foo');
    insert into scheduled_task
      (owner_id, conversation_id, title, prompt, cron, timezone, description)
      values ('foo${id}', ${id}, 'foo', 'foo', 'foo', 'foo', 'foo');
    insert into usage_event
      (owner_id, provider, model, created_at, input, output, cache_read,
        cache_write, cost)
      values ('foo${id}', 'foo', 'foo', now(), 0, 0, 0, 0, 0);
  `);
}

test('the version before workspaces writes to the first one, before and after', async () => {
  const db = createDatabase(url.href);

  const folder = await migrationsBefore(80);

  await migrate(db, { migrationsFolder: folder });
  await rm(folder, { recursive: true });

  const sql = db.$client;

  await fill(sql, 1);
  await applyMigrations(db);
  await fill(sql, 2);

  const workspaces = async (table: string) => {
    const rows = await sql.unsafe<{ workspace_id: number }[]>(
      `select workspace_id from ${table}`
    );

    return rows.map((row) => row.workspace_id);
  };

  expect({
    apps: await workspaces('app'),
    chats: await workspaces('conversation'),
    connectors: await workspaces('connector'),
    credentials: await workspaces('provider_credential'),
    deleted: await workspaces('conversation_deletion'),
    limits: await workspaces('spend_budget'),
    members: [
      ...(await sql.unsafe(
        `select allowed_by_server, email, role, user_id, workspace_id
          from workspace_member order by email`
      )),
    ],
    pins: await workspaces('artifact_pin'),
    projects: await workspaces('project'),
    tasks: await workspaces('scheduled_task'),
    usage: await workspaces('usage_event'),
    workspaces: [
      ...(await sql.unsafe('select id, image_model, name from workspace')),
    ],
  }).toEqual({
    apps: [1, 1],
    chats: [1, 1],
    connectors: [1, 1],
    credentials: [1],
    deleted: [1, 1, 1, 1],
    limits: [1],
    members: [
      ['bar1@bar.com', null],
      ['foo1@bar.com', 'foo1'],
      ['foo2@bar.com', null],
    ].map(([email, userId]) => ({
      allowed_by_server: false,
      email,
      role: 'member',
      user_id: userId,
      workspace_id: 1,
    })),
    pins: [1, 1],
    projects: [1, 1],
    tasks: [1, 1],
    usage: [1, 1],
    workspaces: [{ id: 1, image_model: 'bar', name: 'Lab' }],
  });

  await sql.unsafe(`
    insert into workspace (id, name) values (2, 'foo');
    insert into project (owner_id, name, workspace_id) values ('foo1', 'foo', 2);
  `);

  const refusal = (change: string) =>
    sql.unsafe(change).then(
      () => 'allowed',
      (error: { constraint: string }) => error.constraint
    );

  expect(
    await Promise.all(
      [
        `insert into conversation (id, owner_id, project_id, workspace_id)
          values (3, 'foo1', 1, 2)`,
        `insert into app
          (conversation_id, artifact_id, owner_id, entry_id, title, updated_at,
            workspace_id)
          values (1, 'bar', 'foo1', 1, 'foo', now(), 2)`,
        `insert into artifact_pin
          (conversation_id, artifact_id, owner_id, workspace_id)
          values (1, 'bar', 'foo1', 2)`,
        `update artifact_pin set project_id = 3`,
        `insert into scheduled_task
          (owner_id, conversation_id, title, prompt, cron, timezone,
            description, workspace_id)
          values ('foo1', 1, 'foo', 'foo', 'foo', 'foo', 'foo', 2)`,
      ].map(refusal)
    )
  ).toEqual([
    'conversation_project_workspace_fk',
    'app_conversation_workspace_fk',
    'artifact_pin_conversation_workspace_fk',
    'artifact_pin_project_workspace_fk',
    'scheduled_task_conversation_workspace_fk',
  ]);

  await sql.unsafe('delete from conversation');

  expect([
    ...(await sql.unsafe(
      'select conversation_id, workspace_id from scheduled_task'
    )),
  ]).toEqual([
    { conversation_id: null, workspace_id: 1 },
    { conversation_id: null, workspace_id: 1 },
  ]);

  await sql.close();
});
