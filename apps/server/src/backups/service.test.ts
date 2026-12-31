import { Database } from 'bun:sqlite';
import { beforeEach, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, readdir, stat, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

import { env } from '../env';
import {
  backUp,
  backUpBeforeUpdate,
  backUpDaily,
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

async function keep(name: string) {
  for (const file of ['lab.dump', 'lab.sqlite', 'version']) {
    await Bun.write(join(folder, name, file), 'foo');
  }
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

test('a restore puts a backup in place and keeps what was there', async () => {
  const storage = join(folder, '..', 'lab.sqlite');

  const written = join(folder, '..', 'psql');

  await stub({
    pg_dump: 'printf foo > "${2#--file=}"',
    pg_restore: 'cat "$3" > "${2#--file=}"',
    psql: `cat "\${4#--file=}" > "${written}"`,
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
