import { existsSync } from 'node:fs';
import {
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  rename,
  rm,
  stat,
} from 'node:fs/promises';
import { join } from 'node:path';

import { every } from '../core/turns';
import { env } from '../env';

const DAY_MS = 86_400_000;

const KEPT_DAYS = 14;

const POLL_MS = 3_600_000;

const PARTIAL = 'partial';

const SUMS = 'SHA256SUMS';

const COPY_SQLITE = `
  const { Database } = require('bun:sqlite');
  const [source, target] = process.argv.slice(1);
  new Database(source).run('VACUUM INTO ?', [target]);
`;

const EMPTY_POSTGRES =
  'drop schema if exists drizzle cascade; drop schema public cascade; create schema public';

function nameOf(date: Date) {
  return date.toISOString().replaceAll(':', '-');
}

export function dateOf(name: string) {
  return new Date(name.replace(/T(\d+)-(\d+)-/, 'T$1:$2:'));
}

async function run(
  what: string,
  command: string[],
  variables: Record<string, string> = {}
) {
  const child = Bun.spawn(command, {
    env: { PATH: process.env.PATH, ...variables },
    stderr: 'pipe',
    stdout: 'ignore',
  });

  const [message, code] = await Promise.all([
    new Response(child.stderr).text(),
    child.exited,
  ]);

  if (code !== 0) {
    throw new Error(`${what} failed: ${message.trim()}`);
  }
}

function connection() {
  const { hostname, password, pathname, port, username } = new URL(
    env.DATABASE_URL
  );

  return {
    PGDATABASE: decodeURIComponent(pathname.slice(1)),
    PGHOST: hostname,
    PGPASSWORD: decodeURIComponent(password),
    PGPORT: port || '5432',
    PGUSER: decodeURIComponent(username),
  };
}

export async function listBackups(folder: string) {
  const names = await readdir(folder);

  return names
    .filter(
      (name) =>
        !name.startsWith(PARTIAL) && !Number.isNaN(dateOf(name).getTime())
    )
    .toSorted()
    .toReversed();
}

async function latest(folder: string) {
  await mkdir(folder, { recursive: true });

  const [name] = await listBackups(folder);

  return name;
}

async function clearInterrupted(folder: string) {
  const names = await readdir(folder);

  for (const name of names.filter((entry) => entry.startsWith(PARTIAL))) {
    const partial = join(folder, name);

    const found = await stat(partial).catch(() => undefined);

    if (found && Date.now() - found.mtimeMs > DAY_MS) {
      await rm(partial, { force: true, recursive: true });
    }
  }
}

async function sumOf(path: string) {
  const hasher = new Bun.CryptoHasher('sha256');

  for await (const chunk of Bun.file(path).stream()) {
    hasher.update(chunk);
  }

  return hasher.digest('hex');
}

async function sumsOf(backup: string) {
  const lines = await Promise.all(
    ['lab.dump', 'lab.sqlite'].map(
      async (name) => `${await sumOf(join(backup, name))}  ${name}\n`
    )
  );

  return lines.join('');
}

async function isUnchanged(backup: string) {
  const sums = Bun.file(join(backup, SUMS));

  return (
    !(await sums.exists()) || (await sums.text()) === (await sumsOf(backup))
  );
}

export async function backUp(folder: string, now = new Date()) {
  const name = nameOf(now);

  await mkdir(folder, { recursive: true });
  await clearInterrupted(folder);

  const partial = await mkdtemp(join(folder, `${PARTIAL}-`));

  try {
    await run(
      'The backup',
      [
        'pg_dump',
        '--format=custom',
        `--file=${join(partial, 'lab.dump')}`,
        '--compress=zstd:3',
      ],
      connection()
    );

    await run('The backup', [
      process.execPath,
      '-e',
      COPY_SQLITE,
      env.LAB_STORAGE_PATH,
      join(partial, 'lab.sqlite'),
    ]);

    await Bun.write(join(partial, SUMS), await sumsOf(partial));
    await Bun.write(join(partial, 'version'), env.RAILWAY_GIT_COMMIT_SHA);

    await rename(partial, join(folder, name));
  } catch (error) {
    await rm(partial, { force: true, recursive: true });

    throw error;
  }

  return name;
}

export async function backUpBeforeUpdate(folder: string) {
  if (!existsSync(env.LAB_STORAGE_PATH)) {
    return undefined;
  }

  const last = await latest(folder);

  const version =
    last && (await Bun.file(join(folder, last, 'version')).text());

  return version === env.RAILWAY_GIT_COMMIT_SHA ? undefined : backUp(folder);
}

async function prune(folder: string, recent: (name: string) => boolean) {
  const names = await listBackups(folder);

  const days = [...Map.groupBy(names, (name) => name.slice(0, 10)).values()];

  const newest = new Set(
    days.slice(0, KEPT_DAYS).flatMap(([name]) => name ?? [])
  );

  for (const name of names) {
    if (!newest.has(name) && !recent(name)) {
      await rm(join(folder, name), { recursive: true });
    }
  }
}

export async function backUpDaily(folder: string, now = new Date()) {
  const recent = (name: string) =>
    now.getTime() - dateOf(name).getTime() < DAY_MS;

  const last = await latest(folder);

  if (!last || !recent(last)) {
    await backUp(folder, now);
  }

  await prune(folder, recent);
}

export async function restore(folder: string, name: string) {
  const source = join(folder, name);

  if (!(await listBackups(folder)).includes(name)) {
    throw new Error(`There is no backup named ${name}`);
  }

  if (!(await isUnchanged(source))) {
    throw new Error(`The backup ${name} is damaged, so nothing was changed`);
  }

  const saved = await backUp(folder);

  const script = join(folder, 'restore.sql');

  const incoming = `${env.LAB_STORAGE_PATH}.restoring`;

  try {
    await copyFile(join(source, 'lab.sqlite'), incoming);

    await run('The restore', [
      'pg_restore',
      '--no-owner',
      `--file=${script}`,
      join(source, 'lab.dump'),
    ]);

    await run(
      'The restore',
      [
        'psql',
        '--single-transaction',
        '--set=ON_ERROR_STOP=1',
        `--command=${EMPTY_POSTGRES}`,
        `--file=${script}`,
      ],
      connection()
    );
  } catch (error) {
    await rm(incoming, { force: true });

    throw error;
  } finally {
    await rm(script, { force: true });
  }

  for (const suffix of ['-shm', '-wal']) {
    await rm(`${env.LAB_STORAGE_PATH}${suffix}`, { force: true });
  }

  await rename(incoming, env.LAB_STORAGE_PATH);

  return saved;
}

export function startBackups() {
  const folder = env.LAB_BACKUP_PATH;

  return folder
    ? every(POLL_MS, () => backUpDaily(folder), { immediately: true })
    : () => Promise.resolve();
}
