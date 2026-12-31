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
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { report } from '../core/report';
import { every } from '../core/turns';
import { env } from '../env';

const DAY_MS = 86_400_000;

const KEPT_DAYS = 14;

const POLL_MS = 3_600_000;

const PARTIAL = 'partial';

const OLD_SCRIPT = 'restore.sql';

const SUMS = 'SHA256SUMS';

const FILES = ['lab.dump', 'lab.sqlite', 'version'];

const NAME = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.\d{3}Z$/;

const DAMAGED = 'damaged-';

const COPY_SQLITE = `
  const { Database } = require('bun:sqlite');
  const [source, target] = process.argv.slice(1);
  new Database(source).run('VACUUM INTO ?', [target]);
`;

const CHECK_SQLITE = `
  const { Database } = require('bun:sqlite');

  try {
    const chats = new Database(process.argv[1], { readonly: true });
    const [[answer]] = chats.query('pragma integrity_check(1)').values();

    if (answer !== 'ok') throw new Error(answer);
  } catch ({ message }) {
    console.error(message);
    process.exit(1);
  }
`;

const READING = 'Nothing was changed, because reading the backup';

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

function sizesOf(backup: string) {
  return Promise.all(
    FILES.map((name) =>
      stat(join(backup, name)).then(
        ({ size }) => size,
        ({ code }: NodeJS.ErrnoException) => (code === 'ENOENT' ? 0 : undefined)
      )
    )
  );
}

async function isWhole(backup: string) {
  const sizes = await sizesOf(backup);

  return sizes.every((size) => size !== undefined && size > 0);
}

async function isUnusable(folder: string, name: string) {
  if (name.startsWith(PARTIAL) || name === OLD_SCRIPT) {
    return true;
  }

  return NAME.test(name) && (await sizesOf(join(folder, name))).includes(0);
}

export async function listBackups(folder: string) {
  const names = await readdir(folder);

  const backups = names
    .filter((name) => NAME.test(name))
    .toSorted()
    .toReversed();

  const whole = await Promise.all(
    backups.map((name) => isWhole(join(folder, name)))
  );

  return backups.filter((_, index) => whole[index]);
}

async function takenBy(folder: string, now: Date) {
  const names = await listBackups(folder);

  return names.filter((name) => dateOf(name) <= now);
}

async function latest(folder: string, now: Date) {
  await mkdir(folder, { recursive: true });

  const [name] = await takenBy(folder, now);

  return name;
}

async function discard(path: string) {
  await rm(path, { force: true, recursive: true }).catch(report);
}

async function clearInterrupted(folder: string) {
  for (const name of await readdir(folder)) {
    const path = join(folder, name);

    const found = await stat(path).catch(() => undefined);

    if (
      found &&
      Date.now() - found.mtimeMs > DAY_MS &&
      (await isUnusable(folder, name))
    ) {
      await discard(path);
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

async function giveToOwner(folder: string) {
  const { gid, uid } = await stat(folder);

  const entries = await readdir(folder);

  const names = entries
    .filter((name) => NAME.test(name.replace(DAMAGED, '')))
    .toSorted();

  await run('Sharing the backups', [
    'chown',
    '-R',
    `${uid}:${gid}`,
    ...names.map((name) => join(folder, name)),
  ]).catch(report);
}

function check(what: string, chats: string) {
  return run(what, [process.execPath, '-e', CHECK_SQLITE, chats]);
}

function copyChats(target: string) {
  return run('The backup', [
    process.execPath,
    '-e',
    COPY_SQLITE,
    env.LAB_STORAGE_PATH,
    target,
  ]);
}

async function copyDamagedChats(target: string) {
  for (const suffix of ['', '-wal']) {
    const source = `${env.LAB_STORAGE_PATH}${suffix}`;

    if (existsSync(source)) {
      await copyFile(source, `${target}${suffix}`);
    }
  }
}

async function save(
  folder: string,
  name: string,
  copy: (target: string) => Promise<void>
) {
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

    await copy(join(partial, 'lab.sqlite'));
    await Bun.write(join(partial, SUMS), await sumsOf(partial));
    await Bun.write(join(partial, 'version'), env.RAILWAY_GIT_COMMIT_SHA);

    await rename(partial, join(folder, name));
  } catch (error) {
    await rm(partial, { force: true, recursive: true });

    throw error;
  }

  await giveToOwner(folder);

  return name;
}

export function backUp(folder: string, now = new Date()) {
  return save(folder, nameOf(now), copyChats);
}

async function setAside(folder: string) {
  const damaged =
    existsSync(env.LAB_STORAGE_PATH) &&
    (await check('The check', env.LAB_STORAGE_PATH).then(
      () => false,
      () => true
    ));

  const name = damaged
    ? await save(folder, `${DAMAGED}${nameOf(new Date())}`, copyDamagedChats)
    : await backUp(folder);

  return { damaged, name };
}

export async function backUpBeforeUpdate(folder: string) {
  if (!existsSync(env.LAB_STORAGE_PATH)) {
    return undefined;
  }

  const last = await latest(folder, new Date());

  const version =
    last && (await Bun.file(join(folder, last, 'version')).text());

  return version === env.RAILWAY_GIT_COMMIT_SHA ? undefined : backUp(folder);
}

function isRecent(name: string, now: Date) {
  return now.getTime() - dateOf(name).getTime() < DAY_MS;
}

async function prune(folder: string, now: Date, keptDays: number) {
  const names = await takenBy(folder, now);

  const days = [...Map.groupBy(names, (name) => name.slice(0, 10)).values()];

  const newest = new Set(
    days.slice(0, keptDays).flatMap(([name]) => name ?? [])
  );

  for (const name of names) {
    if (!newest.has(name) && !isRecent(name, now)) {
      await discard(join(folder, name));
    }
  }
}

export async function backUpDaily(folder: string, now = new Date()) {
  const last = await latest(folder, now);

  if (!last || !isRecent(last, now)) {
    await prune(folder, now, KEPT_DAYS - 1);
    await backUp(folder, now);
  }

  await prune(folder, now, KEPT_DAYS);
}

export async function restore(folder: string, name: string) {
  const source = join(folder, name);

  if (!(await listBackups(folder)).includes(name)) {
    throw new Error(
      NAME.test(name) && existsSync(source)
        ? `The backup ${name} is incomplete, so nothing was changed`
        : `There is no backup named ${name}`
    );
  }

  if (!(await isUnchanged(source))) {
    throw new Error(`The backup ${name} is damaged, so nothing was changed`);
  }

  const workspace = await mkdtemp(join(tmpdir(), 'lab-restore-'));

  const script = join(workspace, 'lab.sql');

  const incoming = `${env.LAB_STORAGE_PATH}.restoring`;

  try {
    await copyFile(join(source, 'lab.sqlite'), incoming);
    await check(READING, incoming);

    await run(READING, [
      'pg_restore',
      '--no-owner',
      `--file=${script}`,
      join(source, 'lab.dump'),
    ]);

    const saved = await setAside(folder);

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

    for (const suffix of ['-shm', '-wal']) {
      await rm(`${env.LAB_STORAGE_PATH}${suffix}`, { force: true });
    }

    await rename(incoming, env.LAB_STORAGE_PATH);

    return saved;
  } finally {
    await rm(incoming, { force: true });
    await rm(workspace, { force: true, recursive: true });
  }
}

export function startBackups() {
  const folder = env.LAB_BACKUP_PATH;

  return folder
    ? every(POLL_MS, () => backUpDaily(folder), { immediately: true })
    : () => Promise.resolve();
}
