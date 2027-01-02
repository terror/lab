import { Database } from 'bun:sqlite';
import { beforeEach, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  rm,
  stat,
  utimes,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

import { db } from '../core/db';
import { env } from '../env';
import { openBucket } from './bucket';
import {
  backUp,
  backUpBeforeUpdate,
  backUpDaily,
  copyDaily,
  finishRestore,
  listBackups,
  restore,
} from './service';

const path = process.env.PATH;

let folder = '';

async function stub(commands: Record<string, string>) {
  const bin = await mkdtemp(join(tmpdir(), 'lab-bin-'));

  for (const [name, script] of Object.entries(commands)) {
    await Bun.write(join(bin, name), `#!/bin/sh\n${script}\n`);
    await chmod(join(bin, name), 0o755);
  }

  process.env.PATH = [bin, path].join(delimiter);
}

function noon(day: number) {
  return new Date(Date.UTC(2026, 0, day, 12));
}

function named(day: number, hour: number) {
  return `2026-01-${String(day).padStart(2, '0')}T${hour}-00-00.000Z`;
}

async function psql(written: string, code = 0) {
  const script = join(await mkdtemp(join(tmpdir(), 'lab-psql-')), 'comment.js');

  await Bun.write(
    script,
    `await new Bun.SQL(${JSON.stringify(env.DATABASE_URL)}).unsafe(process.argv[2].slice('--command='.length));`
  );

  return `cat "\${4#--file=}" > "${written}"
"${process.execPath}" "${script}" "$5"
exit ${code}`;
}

async function mark(name: string) {
  await db.$client.unsafe(`comment on schema public is '${name}'`);
}

async function keep(name: string) {
  for (const file of ['lab.dump', 'lab.sqlite', 'version']) {
    await Bun.write(join(folder, name, file), 'foo');
  }
}

function bucketOf(stored: Map<string, string>) {
  const server = Bun.serve({
    fetch: async (request) => {
      const { pathname, searchParams } = new URL(request.url);

      const key = decodeURIComponent(pathname.slice('/foo/'.length));

      if (request.method === 'PUT') {
        stored.set(key, await request.text());

        return new Response();
      }

      if (request.method === 'DELETE') {
        stored.delete(key);

        return new Response(null, { status: 204 });
      }

      const after = searchParams.get('continuation-token') ?? '';

      const [first, second, next] = [...stored.keys()]
        .toSorted()
        .filter((name) => name > after);

      const keys = [first, second].flatMap((name) => name ?? []);

      return new Response(
        `<ListBucketResult>
          ${keys.map((name) => `<Contents><Key>${name}</Key></Contents>`).join('')}
          <IsTruncated>${Boolean(next)}</IsTruncated>
          ${next ? `<NextContinuationToken>${second}</NextContinuationToken>` : ''}
        </ListBucketResult>`,
        { headers: { 'content-type': 'application/xml' } }
      );
    },
    port: 0,
  });

  return openBucket({
    accessKeyId: 'bar',
    bucket: 'foo',
    endpoint: server.url.href,
    secretAccessKey: 'baz',
  });
}

function tables(file: string) {
  using database = new Database(file, { readonly: true });

  return database.query('select name from sqlite_schema order by name').all();
}

beforeEach(async () => {
  folder = join(await mkdtemp(join(tmpdir(), 'lab-backups-')), 'foo');

  await stub({ pg_dump: 'printf "$PGDATABASE $3" > "${2#--file=}"' });
});

test('a backup holds both databases and the version that wrote them', async () => {
  const name = await backUp(folder, new Date('2026-01-02T03:04:05.678Z'));

  const text = (file: string) => Bun.file(join(folder, name, file)).text();

  expect({
    dump: await text('lab.dump'),
    name,
    tables: tables(join(folder, name, 'lab.sqlite')),
    version: await text('version'),
  }).toEqual({
    dump: `${new URL(env.DATABASE_URL).pathname.slice(1)} --compress=zstd:3`,
    name: '2026-01-02T03-04-05.678Z',
    tables: tables(env.LAB_STORAGE_PATH),
    version: 'development',
  });
});

test('each day has one backup and the newest 14 are kept', async () => {
  for (let day = 1; day <= 15; day++) {
    await backUpDaily(folder, noon(day));
  }

  await backUpDaily(folder, new Date(Date.UTC(2026, 0, 16)));

  expect((await readdir(folder)).toSorted()).toEqual(
    Array.from(
      { length: 14 },
      (_, index) =>
        `2026-01-${String(index + 2).padStart(2, '0')}T12-00-00.000Z`
    )
  );
});

test('backups made for updates are cleared too, except the last day’s', async () => {
  for (let day = 1; day <= 16; day++) {
    await keep(named(day, 12));
    await keep(named(day, 18));
  }

  await backUpDaily(folder, new Date(Date.UTC(2026, 0, 17)));

  expect((await readdir(folder)).toSorted()).toEqual([
    ...Array.from({ length: 13 }, (_, index) => named(index + 3, 18)),
    named(16, 12),
    named(16, 18),
  ]);
});

test('old backups are cleared even if a new one fails', async () => {
  for (let day = 1; day <= 20; day++) {
    await keep(named(day, 12));
  }

  await stub({ pg_dump: 'exit 1' });
  await backUpDaily(folder, noon(21)).catch(() => undefined);
  await backUpDaily(folder, noon(22)).catch(() => undefined);

  expect((await readdir(folder)).toSorted()).toEqual(
    Array.from({ length: 13 }, (_, index) => named(index + 8, 12))
  );
});

test('a backup that can’t be deleted doesn’t stop new ones', async () => {
  for (let day = 1; day <= 14; day++) {
    await keep(named(day, 12));
  }

  await chmod(join(folder, named(1, 12)), 0o500);
  await backUpDaily(folder, noon(15));
  await chmod(join(folder, named(1, 12)), 0o700);

  expect((await listBackups(folder))[0]).toBe(named(15, 12));
});

test('Lab is backed up before a new version starts', async () => {
  await backUp(folder, new Date(0));

  const same = await backUpBeforeUpdate(folder);

  env.RAILWAY_GIT_COMMIT_SHA = 'foo';

  const updated = await backUpBeforeUpdate(folder);

  expect({ kept: (await readdir(folder)).toSorted(), same }).toEqual({
    kept: ['1970-01-01T00-00-00.000Z', String(updated)],
    same: undefined,
  });
});

test('an incomplete newest backup is passed over', async () => {
  await keep(named(1, 12));
  await mkdir(join(folder, named(2, 12)));
  await keep(named(3, 12));
  await Bun.write(join(folder, named(3, 12), 'version'), '');

  const name = await backUpBeforeUpdate(folder);

  expect(await listBackups(folder)).toEqual([String(name), named(1, 12)]);
});

test('a backup from a clock that was ahead doesn’t stop new ones', async () => {
  const ahead = named(20, 12);

  await keep(ahead);
  await backUpDaily(folder, noon(1));
  await backUpDaily(folder, noon(2));

  expect(await listBackups(folder)).toEqual([
    ahead,
    named(2, 12),
    named(1, 12),
  ]);
});

test('a failed backup leaves nothing behind', async () => {
  await stub({ pg_dump: 'echo foo >&2; exit 1' });

  const message = await backUp(folder).catch((error: Error) => error.message);

  expect({ kept: await readdir(folder), message }).toEqual({
    kept: [],
    message: 'The backup failed: foo',
  });
});

test('backups belong to whoever owns the folder', async () => {
  const given = join(folder, '..', 'chown');

  await keep(named(1, 12));

  await stub({
    chown: `echo "$@" > "${given}"; exit 1`,
    pg_dump: 'printf foo > "${2#--file=}"',
  });

  const name = await backUp(folder, noon(2));

  const { gid, uid } = await stat(folder);

  expect(await Bun.file(given).text()).toBe(
    `-R ${uid}:${gid} ${join(folder, named(1, 12))} ${join(folder, name)}\n`
  );
});

test('two backups at once are both whole', async () => {
  await stub({ pg_dump: 'sleep 0.2; printf foo > "${2#--file=}"' });

  const names = await Promise.all([
    backUp(folder, noon(1)),
    backUp(folder, noon(2)),
  ]);

  const contents = names.map(async (name) => ({
    dump: await Bun.file(join(folder, name, 'lab.dump')).text(),
    tables: tables(join(folder, name, 'lab.sqlite')),
  }));

  const whole = { dump: 'foo', tables: tables(env.LAB_STORAGE_PATH) };

  expect(await Promise.all(contents)).toEqual([whole, whole]);
});

test('a backup clears old unfinished ones, but not one still being made', async () => {
  await mkdir(join(folder, 'partial-1'), { recursive: true });
  await mkdir(join(folder, 'partial-2'));
  await mkdir(join(folder, named(2, 12)));
  await mkdir(join(folder, named(3, 12)));

  await Bun.write(join(folder, 'restore.sql'), 'foo');
  await utimes(join(folder, 'partial-1'), noon(1), noon(1));
  await utimes(join(folder, named(2, 12)), noon(1), noon(1));

  await utimes(join(folder, 'restore.sql'), noon(1), noon(1));

  const name = await backUp(folder, noon(1));

  expect({
    backups: await listBackups(folder),
    kept: (await readdir(folder)).toSorted(),
  }).toEqual({
    backups: [name],
    kept: [name, named(3, 12), 'partial-2'],
  });
});

test('a restore keeps its copy of the database to itself', async () => {
  const seen = join(folder, '..', 'psql');

  await stub({
    pg_dump: 'printf foo > "${2#--file=}"',
    pg_restore: 'cat "$3" > "${2#--file=}"',
    psql: `ls "${folder}" > "${seen}"; ls -ld "$(dirname "\${4#--file=}")" | cut -c1-10 >> "${seen}"; dirname "\${4#--file=}" >> "${seen}"`,
  });

  env.LAB_STORAGE_PATH = join(folder, '..', 'lab.sqlite');

  const name = await backUp(folder, new Date(0));

  const kept = await restore(folder, name);

  const [first, second, mode, workspace = ''] = (
    await Bun.file(seen).text()
  ).split('\n');

  expect({
    backups: [first, second],
    left: existsSync(workspace),
    mode,
  }).toEqual({ backups: [name, kept.name], left: false, mode: 'drwx------' });
});

test('a restore works even if the reply from Postgres is lost', async () => {
  const storage = join(folder, '..', 'lab.sqlite');

  const written = join(folder, '..', 'psql');

  await stub({
    pg_dump: 'printf foo > "${2#--file=}"',
    pg_restore: 'cat "$3" > "${2#--file=}"',
    psql: await psql(written, 1),
  });

  env.LAB_STORAGE_PATH = storage;

  using database = new Database(storage);

  database.run('create table foo (id)');

  const name = await backUp(folder, new Date(0));

  database.run('create table bar (id)');
  database.close();

  const saved = await restore(folder, name);

  expect({
    postgres: await Bun.file(written).text(),
    restored: tables(storage),
    saved: tables(join(folder, saved.name, 'lab.sqlite')),
  }).toEqual({
    postgres: 'foo',
    restored: [{ name: 'foo' }],
    saved: [{ name: 'bar' }, { name: 'foo' }],
  });
});

test('a restore that was cut off is finished, keeping the chats written since', async () => {
  const storage = join(folder, '..', 'lab.sqlite');

  env.LAB_STORAGE_PATH = storage;

  using database = new Database(storage);

  database.run('create table foo (id)');
  database.close();

  const name = await backUp(folder, new Date(0));

  await Bun.write(storage, 'bar');
  await Bun.write(`${storage}-wal`, 'baz');
  await Bun.write(`${storage}.restoring`, 'bob');
  await mark(name);

  const finished = await finishRestore(folder);

  await Bun.write(`${storage}.restoring`, 'bob');

  const again = await finishRestore(folder);

  const aside = (await readdir(folder)).find((entry) =>
    entry.startsWith('replaced-')
  );

  expect({
    again,
    aside: await Bun.file(join(folder, String(aside), 'lab.sqlite')).text(),
    finished,
    left: (await readdir(join(folder, '..'))).toSorted(),
    restored: tables(storage),
  }).toEqual({
    again: undefined,
    aside: 'bar',
    finished: name,
    left: ['foo', 'lab.sqlite'],
    restored: [{ name: 'foo' }],
  });
});

test.each([
  ['missing', (backup: string) => rm(backup, { recursive: true })],
  ['damaged', (backup: string) => Bun.write(join(backup, 'lab.dump'), 'foo')],
  [
    'damaged and from an older version',
    async (backup: string) => {
      await rm(join(backup, 'SHA256SUMS'));
      await Bun.write(join(backup, 'lab.sqlite'), 'foo');
    },
  ],
])('a restore isn’t finished if its backup is %s', async (_, harm) => {
  const storage = join(folder, '..', 'lab.sqlite');

  const name = await backUp(folder, new Date(0));

  await harm(join(folder, name));
  await Bun.write(storage, 'bar');
  await mark(name);

  env.LAB_STORAGE_PATH = storage;

  const finished = await finishRestore(folder);

  const [left] = await db.$client.unsafe(
    "select obj_description('public'::regnamespace, 'pg_namespace') as name"
  );

  expect({
    chats: await Bun.file(storage).text(),
    finished,
    left,
  }).toEqual({ chats: 'bar', finished: undefined, left: { name: null } });
});

test('a restore that can’t be finished yet keeps the chats once', async () => {
  const storage = join(folder, '..', 'lab.sqlite');

  const name = await backUp(folder, new Date(0));

  await Bun.write(storage, 'bar');
  await mkdir(`${storage}-shm`);
  await mark(name);

  env.LAB_STORAGE_PATH = storage;

  const failed = () => finishRestore(folder).then(Boolean, () => 'failed');

  const tries = [await failed(), await failed()];

  await rm(`${storage}-shm`, { recursive: true });

  const finished = await finishRestore(folder);

  const kept = (await readdir(folder)).toSorted();

  expect({ finished, kept, tries }).toEqual({
    finished: name,
    kept: [name, expect.stringMatching(/^replaced-\S+Z$/)],
    tries: ['failed', 'failed'],
  });
});

test.each([
  [
    'pg_restore',
    'Nothing was changed, because Postgres stopped during the restore',
  ],
  [
    'psql',
    'Postgres stopped before the restore was done. Lab finishes it when it starts',
  ],
])('a restore stops if Postgres does during %s', async (program, expected) => {
  const script = join(folder, '..', 'stop.js');

  await Bun.write(
    script,
    `await new Bun.SQL(${JSON.stringify(env.DATABASE_URL)}).unsafe("select pg_terminate_backend(pid) from pg_locks where locktype = 'advisory' and database = (select oid from pg_database where datname = current_database())");`
  );

  const storage = join(folder, '..', 'lab.sqlite');

  await stub({
    pg_dump: 'printf foo > "${2#--file=}"',
    pg_restore: 'exit 0',
    psql: 'exit 0',
    [program]: `"${process.execPath}" "${script}"`,
  });

  env.LAB_STORAGE_PATH = storage;

  using database = new Database(storage);

  database.run('create table foo (id)');

  const name = await backUp(folder, new Date(0));

  database.run('create table bar (id)');
  database.close();

  const message = await restore(folder, name).catch(
    (error: Error) => error.message
  );

  expect({ message, tables: tables(storage) }).toEqual({
    message: expected,
    tables: [{ name: 'bar' }, { name: 'foo' }],
  });
});

test('one restore runs at a time, and starting Lab waits for it', async () => {
  await stub({
    pg_dump: 'printf foo > "${2#--file=}"',
    pg_restore: 'sleep 0.5; exit 1',
  });

  const name = await backUp(folder, new Date(0));

  let running = true;

  const first = restore(folder, name).catch(() => {
    running = false;
  });

  await Bun.sleep(200);

  const second = await restore(folder, name).catch(
    (error: Error) => error.message
  );

  const during = running;

  await finishRestore(folder);

  expect({ after: running, during, second }).toEqual({
    after: false,
    during: true,
    second: 'Another restore is still running',
  });

  await first;
});

test('a backup that changed since it was made isn’t restored', async () => {
  const name = await backUp(folder, new Date(0));

  await Bun.write(join(folder, name, 'lab.dump'), 'foo');

  const message = await restore(folder, name).catch(
    (error: Error) => error.message
  );

  expect({ kept: await readdir(folder), message }).toEqual({
    kept: [name],
    message: `The backup ${name} is damaged, so nothing was changed`,
  });
});

test('damaged chats are put aside by a restore', async () => {
  const storage = join(folder, '..', 'lab.sqlite');

  await stub({
    chown: `echo "$3 $4" > "${join(folder, 'given')}"`,
    pg_dump: 'printf foo > "${2#--file=}"',
    pg_restore: 'exit 0',
    psql: 'exit 0',
  });

  env.LAB_STORAGE_PATH = storage;

  using database = new Database(storage);

  database.run('create table foo (id)');
  database.close();

  const name = await backUp(folder, new Date(0));

  await Bun.write(storage, 'bar');
  await Bun.write(`${storage}-wal`, 'baz');

  const saved = await restore(folder, name);

  expect({
    backups: await listBackups(folder),
    damaged: saved.damaged,
    files: (await readdir(join(folder, saved.name))).toSorted(),
    given: await Bun.file(join(folder, 'given')).text(),
    kept: await Bun.file(join(folder, saved.name, 'lab.sqlite')).text(),
    left: (await readdir(join(folder, '..'))).toSorted(),
    restored: tables(storage),
  }).toEqual({
    backups: [name],
    damaged: true,
    files: [
      'SHA256SUMS',
      'lab.dump',
      'lab.sqlite',
      'lab.sqlite-wal',
      'version',
    ],
    given: `${join(folder, name)} ${join(folder, saved.name)}\n`,
    kept: 'bar',
    left: ['foo', 'lab.sqlite'],
    restored: [{ name: 'foo' }],
  });
});

test.each([
  ['a name without a backup', 'bar', 'There is no backup named bar'],
  [
    'an incomplete backup',
    named(1, 12),
    `The backup ${named(1, 12)} is incomplete, so nothing was changed`,
  ],
  [
    'damaged chats',
    named(2, 12),
    'Nothing was changed, because reading the backup failed: file is not a database',
  ],
  [
    'a damaged database',
    named(3, 12),
    'Nothing was changed, because reading the backup failed: baz',
  ],
])('%s can’t be restored', async (_, name, expected) => {
  await stub({
    pg_dump: 'printf foo > "${2#--file=}"',
    pg_restore: 'echo baz >&2; exit 1',
  });

  await mkdir(join(folder, named(1, 12)), { recursive: true });
  await keep(named(2, 12));
  await backUp(folder, noon(3));

  const before = (await readdir(folder)).toSorted();

  const message = await restore(folder, name).catch(
    (error: Error) => error.message
  );

  expect({ kept: (await readdir(folder)).toSorted(), message }).toEqual({
    kept: before,
    message: expected,
  });
});

test('the newest backup is copied to the bucket once a day, and two weeks of copies are kept', async () => {
  const stored = new Map<string, string>();

  const bucket = bucketOf(stored);

  for (let day = 1; day <= 16; day++) {
    await keep(named(day, 12));
    await copyDaily(bucket, folder, noon(day));
    await keep(named(day, 18));
    await copyDaily(bucket, folder, new Date(Date.UTC(2026, 0, day, 19)));
  }

  expect(Object.fromEntries(stored)).toEqual(
    Object.fromEntries(
      Array.from({ length: 14 }, (_, index) => named(index + 3, 12)).flatMap(
        (name) => [
          [`${name}/lab.dump`, 'foo'],
          [`${name}/lab.sqlite`, 'foo'],
          [`${name}/version`, 'foo'],
        ]
      )
    )
  );
});

test('a copy that was cut off is finished, and what is left of an older one is cleared', async () => {
  const stored = new Map([
    [`${named(1, 12)}/lab.dump`, 'bar'],
    [`${named(2, 12)}/lab.dump`, 'bar'],
    ['qux/version', 'bar'],
  ]);

  await keep(named(1, 12));
  await keep(named(2, 12));
  await Bun.write(join(folder, named(2, 12), 'SHA256SUMS'), 'foo');
  await copyDaily(bucketOf(stored), folder, noon(3));

  expect(Object.fromEntries(stored)).toEqual({
    [`${named(2, 12)}/SHA256SUMS`]: 'foo',
    [`${named(2, 12)}/lab.dump`]: 'bar',
    [`${named(2, 12)}/lab.sqlite`]: 'foo',
    [`${named(2, 12)}/version`]: 'foo',
    'qux/version': 'bar',
  });
});
