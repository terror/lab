import { Database } from 'bun:sqlite';
import { beforeEach, expect, test } from 'bun:test';
import { chmod, mkdtemp, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

import { env } from '../env';
import { backUp, backUpBeforeUpdate, backUpDaily } from './service';

const path = process.env.PATH;

let folder = '';

async function pgDump(script: string) {
  const bin = await mkdtemp(join(tmpdir(), 'lab-bin-'));

  await Bun.write(join(bin, 'pg_dump'), `#!/bin/sh\n${script}\n`);
  await chmod(join(bin, 'pg_dump'), 0o755);

  process.env.PATH = [bin, path].join(delimiter);
}

function noon(day: number) {
  return new Date(Date.UTC(2026, 0, day, 12));
}

function tables(file: string) {
  using database = new Database(file, { readonly: true });

  return database.query('select name from sqlite_schema order by name').all();
}

beforeEach(async () => {
  folder = join(await mkdtemp(join(tmpdir(), 'lab-backups-')), 'foo');

  await pgDump('printf "$PGDATABASE" > "${2#--file=}"');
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
    dump: new URL(env.DATABASE_URL).pathname.slice(1),
    name: '2026-01-02T03-04-05Z',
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
      (_, index) => `2026-01-${String(index + 2).padStart(2, '0')}T12-00-00Z`
    )
  );
});

test('Lab is backed up before a new version starts', async () => {
  await backUp(folder, new Date(0));

  const same = await backUpBeforeUpdate(folder);

  env.RAILWAY_GIT_COMMIT_SHA = 'foo';

  const updated = await backUpBeforeUpdate(folder);

  expect({ kept: (await readdir(folder)).toSorted(), same }).toEqual({
    kept: ['1970-01-01T00-00-00Z', String(updated)],
    same: undefined,
  });
});

test('a failed backup leaves nothing behind', async () => {
  await pgDump('echo foo >&2; exit 1');

  const message = await backUp(folder).catch((error: Error) => error.message);

  expect({ kept: await readdir(folder), message }).toEqual({
    kept: [],
    message: 'The backup failed: foo',
  });
});
