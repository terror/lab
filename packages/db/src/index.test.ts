import { SQL } from 'bun';
import { afterAll, afterEach, beforeEach, expect, test } from 'bun:test';
import { migrate } from 'drizzle-orm/bun-sql/migrator';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { applyMigrations, createDatabase } from '.';

const url = new URL(
  process.env.DATABASE_URL ?? 'postgres://lab:lab@127.0.0.1:5432/lab'
);

const upload = '00000000-0000-4000-8000-000000000001';

const admin = new SQL(url.href);

const database = `lab_migrations_${process.pid}`;

url.pathname = `/${database}`;

beforeEach(async () => {
  await admin.unsafe(`drop database if exists "${database}" with (force)`);
  await admin.unsafe(`create database "${database}"`);
});

afterEach(async () => {
  await admin.unsafe(`drop database if exists "${database}" with (force)`);
});

afterAll(() => admin.close());

async function migrateBefore(
  db: ReturnType<typeof createDatabase>,
  index: number
) {
  const folder = await mkdtemp(join(tmpdir(), 'lab-migrations-'));

  await cp(fileURLToPath(new URL('../migrations', import.meta.url)), folder, {
    recursive: true,
  });

  const journal = Bun.file(join(folder, 'meta/_journal.json'));

  const { entries, ...rest } = await journal.json();

  await journal.write(
    JSON.stringify({ ...rest, entries: entries.slice(0, index) })
  );

  await migrate(db, { migrationsFolder: folder });
  await rm(folder, { recursive: true });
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

async function rows(sql: SQL) {
  const saved = [];

  for (const table of [
    'app',
    'artifact_pin',
    'connector',
    'conversation',
    'conversation_deletion',
    'document',
    'project',
    'provider_credential',
    'scheduled_task',
    'spend_budget',
    'usage_event',
    'workspace_member',
  ]) {
    saved.push([
      table,
      ...(await sql.unsafe(
        `select to_jsonb("${table}") - 'role' - 'workspace_id' as row
          from "${table}" order by 1`
      )),
    ]);
  }

  return saved;
}

test('databases from before and after the workspace columns came lose only those', async () => {
  const db = createDatabase(url.href);

  const sql = db.$client;

  await migrateBefore(db, 80);
  await fill(sql, 1);
  await migrateBefore(db, 82);
  await fill(sql, 2);

  await sql.unsafe(`
    insert into library_item
      (entry_id, position, conversation_id, owner_id, name, kind, mime_type,
        size, content, created_at)
      values (1, 1, 1, 'foo1', 'foo', 'file', 'foo', 3, 'foo', now());
    insert into document (owner_id, workspace_id, entry_id, position, name)
      values ('foo1', 1, 1, 1, 'foo');
  `);

  const saved = await rows(sql);

  await applyMigrations(db);

  expect(await rows(sql)).toEqual(saved);

  await fill(sql, 3);

  expect([
    ...(await sql.unsafe(
      `select allowed_by_server, email, user_id
        from workspace_member order by email`
    )),
    ...(await sql.unsafe('select id, image_model from workspace')),
  ]).toEqual([
    { allowed_by_server: false, email: 'bar1@bar.com', user_id: null },
    { allowed_by_server: false, email: 'foo1@bar.com', user_id: 'foo1' },
    { allowed_by_server: false, email: 'foo2@bar.com', user_id: null },
    { allowed_by_server: false, email: 'foo3@bar.com', user_id: null },
    { id: 1, image_model: 'bar' },
  ]);

  await sql.close();
});

test('the workspace columns stay while there is a second workspace', async () => {
  const db = createDatabase(url.href);

  const sql = db.$client;

  await migrateBefore(db, 82);
  await sql.unsafe('insert into workspace (id) values (2)');

  const columns = () =>
    sql.unsafe(`
      select table_name, column_name from information_schema.columns
        where table_schema = 'public' order by 1, 2
    `);

  const saved = await columns();

  const refused = await applyMigrations(db).catch((error: Error) => error);

  expect(refused).toMatchObject({
    cause: {
      message:
        'This database has more than one workspace, so nothing was changed',
    },
  });

  expect(await columns()).toEqual(saved);

  await sql.close();
});

test('side chats that were shared, pinned or given a task stop being hidden', async () => {
  const db = createDatabase(url.href);

  const sql = db.$client;

  await migrateBefore(db, 83);
  await fill(sql, 1);

  await sql.unsafe(`
    insert into conversation
      (id, owner_id, aside, opened_in_id, shared_at, pinned_at, deleted_at)
      values
        (2, 'foo1', true, 1, null, null, null),
        (3, 'foo1', true, 1, now(), null, null),
        (4, 'foo1', true, 1, null, now(), null),
        (5, 'foo1', true, 1, null, null, null),
        (6, 'foo1', true, 1, now(), null, now()),
        (7, 'foo1', true, null, now(), now(), null);
    insert into scheduled_task
      (owner_id, conversation_id, title, prompt, cron, timezone, description)
      values ('foo1', 5, 'foo', 'foo', 'foo', 'foo', 'foo');
  `);

  await applyMigrations(db);

  const hidden = await sql.unsafe<{ id: number }[]>(
    'select id from conversation where aside order by id'
  );

  await sql.close();

  expect(hidden.map(({ id }) => id)).toEqual([2, 6, 7]);
});

test('side chats that were moved into another project stop being hidden', async () => {
  const db = createDatabase(url.href);

  const sql = db.$client;

  await migrateBefore(db, 87);
  await fill(sql, 1);

  await sql.unsafe(`
    insert into project (owner_id, name) values ('foo1', 'bar');
    insert into conversation
      (id, owner_id, project_id, aside, opened_in_id, deleted_at)
      values
        (2, 'foo1', null, false, null, null),
        (3, 'foo1', 1, true, 1, null),
        (4, 'foo1', 2, true, 1, null),
        (5, 'foo1', 2, true, 1, now()),
        (6, 'foo1', null, true, 1, null),
        (7, 'foo1', null, true, 2, null),
        (8, 'foo1', 1, true, 2, null);
  `);

  await applyMigrations(db);

  const hidden = await sql.unsafe<{ id: number }[]>(
    'select id from conversation where aside order by id'
  );

  await sql.close();

  expect(hidden.map(({ id }) => id)).toEqual([3, 5, 6, 7]);
});

test('edited documents left behind by deleted chats go with their versions', async () => {
  const db = createDatabase(url.href);

  const sql = db.$client;

  await migrateBefore(db, 84);
  await fill(sql, 1);

  await sql.unsafe(`
    insert into upload (id, owner_id, content, mime_type)
      values ('${upload}', 'foo1', 'foo', 'foo');
    insert into library_item
      (entry_id, position, conversation_id, owner_id, name, kind, mime_type,
        size, content, created_at)
      values (1, 0, 1, 'foo1', 'foo', 'file', 'foo', 3, 'foo', now());
    insert into document (owner_id, entry_id, position, name)
      values
        ('foo1', 1, 0, 'kept'),
        ('foo1', 1, 1, 'other position'),
        ('foo1', 2, 0, 'other message');
    insert into document_version (document_id, number, upload_id)
      select id, 1, '${upload}' from document;
  `);

  await applyMigrations(db);

  const left = await sql.unsafe(`
    select name, number from document
      left join document_version on document_id = id
  `);

  const [versions] = await sql.unsafe(
    'select count(*)::int as count from document_version'
  );

  await sql.close();

  expect([...left]).toEqual([{ name: 'kept', number: 1 }]);
  expect(versions).toEqual({ count: 1 });
});

test('queries are planned without compiling them first', async () => {
  const { $client: sql } = createDatabase(url.href);

  const [setting] = await sql.unsafe('show jit');

  await sql.close();

  expect(setting).toEqual({ jit: 'off' });
});
