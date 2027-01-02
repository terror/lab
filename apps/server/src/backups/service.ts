import { existsSync } from 'node:fs';
import {
  copyFile,
  mkdir,
  mkdtemp,
  open,
  readdir,
  rename,
  rm,
  stat,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { db } from '../core/db';
import { report } from '../core/report';
import { every } from '../core/turns';
import { env } from '../env';
import { type Bucket, backupBucket } from './bucket';

const DAY_MS = 86_400_000;

const KEPT_DAYS = 14;

const POLL_MS = 3_600_000;

const DAMAGED = 65;

const PARTIAL = 'partial';

const OLD_SCRIPT = 'restore.sql';

const SUMS = 'SHA256SUMS';

const FILES = ['lab.dump', 'lab.sqlite', 'version'];

const COPIED = ['lab.dump', 'lab.sqlite', SUMS, 'version'];

const NAME = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.\d{3}Z$/;

const ASIDE = /^(damaged|replaced)-/;

const RESTORE_LOCK = 5_224_737;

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
  } catch ({ code, message }) {
    console.error(message);
    process.exit(/^SQLITE_(CANTOPEN|FULL|IOERR|NOMEM)/.test(code) ? 1 : ${DAMAGED});
  }
`;

const READING = 'Nothing was changed, because reading the backup';

const EMPTY_POSTGRES =
  'drop schema if exists drizzle cascade; drop schema public cascade; create schema public';

const NOTICE_DEAD_CONNECTIONS =
  'set tcp_keepalives_idle = 10; set tcp_keepalives_interval = 5; set tcp_keepalives_count = 3';

class DamagedError extends Error {}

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
    const failure = `${what} failed: ${message.trim()}`;

    throw code === DAMAGED ? new DamagedError(failure) : new Error(failure);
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
    .filter((name) => NAME.test(name.replace(ASIDE, '')))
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

async function copyRawChats(target: string) {
  for (const suffix of ['', '-wal']) {
    const source = `${env.LAB_STORAGE_PATH}${suffix}`;

    if (existsSync(source)) {
      await copyFile(source, `${target}${suffix}`);
    }
  }
}

async function add(
  folder: string,
  name: string,
  fill: (partial: string) => Promise<void>
) {
  await mkdir(folder, { recursive: true });
  await clearInterrupted(folder);

  const partial = await mkdtemp(join(folder, `${PARTIAL}-`));

  try {
    await fill(partial);
    await rename(partial, join(folder, name));
  } catch (error) {
    await rm(partial, { force: true, recursive: true });

    throw error;
  }

  await giveToOwner(folder);

  return name;
}

function save(
  folder: string,
  name: string,
  copy: (target: string) => Promise<void>
) {
  return add(folder, name, async (partial) => {
    await run(
      'The backup',
      [
        'pg_dump',
        '--format=custom',
        `--file=${join(partial, 'lab.dump')}`,
        '--compress=zstd:3',
        '--no-comments',
      ],
      connection()
    );

    await copy(join(partial, 'lab.sqlite'));
    await Bun.write(join(partial, SUMS), await sumsOf(partial));
    await Bun.write(join(partial, 'version'), env.RAILWAY_GIT_COMMIT_SHA);
  });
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
    ? await save(folder, `damaged-${nameOf(new Date())}`, copyRawChats)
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

function outdated(names: string[], now: Date, keptDays: number) {
  const days = [...Map.groupBy(names, (name) => name.slice(0, 10)).values()];

  const newest = new Set(
    days.slice(0, keptDays).flatMap(([name]) => name ?? [])
  );

  return names.filter((name) => !newest.has(name) && !isRecent(name, now));
}

async function prune(folder: string, now: Date, keptDays: number) {
  for (const name of outdated(await takenBy(folder, now), now, keptDays)) {
    await discard(join(folder, name));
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

async function copiesIn(bucket: Bucket, now: Date) {
  const keys = await bucket.keys();

  const copies = Map.groupBy(
    keys.filter((key) => NAME.test(key.split('/')[0] ?? '')),
    (key) => key.slice(0, key.indexOf('/'))
  );

  const whole = [...copies.keys()]
    .filter((name) => copies.get(name)?.includes(`${name}/version`))
    .toSorted()
    .toReversed();

  return { copies, taken: whole.filter((name) => dateOf(name) <= now), whole };
}

async function upload(
  bucket: Bucket,
  folder: string,
  name: string,
  copied: string[]
) {
  for (const file of COPIED) {
    const key = `${name}/${file}`;

    if (!copied.includes(key) && existsSync(join(folder, name, file))) {
      await bucket.put(key, join(folder, name, file));
    }
  }

  console.log(`Copied the backup ${name} to the bucket`);
}

export async function copyDaily(
  bucket: Bucket,
  folder: string,
  now = new Date()
) {
  const before = await copiesIn(bucket, now);

  const [last] = before.taken;

  const [newest] = await takenBy(folder, now);

  if (newest && (!last || (newest > last && !isRecent(last, now)))) {
    await upload(bucket, folder, newest, before.copies.get(newest) ?? []);
  }

  const { copies, taken, whole } = await copiesIn(bucket, now);

  const old = new Set(outdated(taken, now, KEPT_DAYS));

  for (const [name, keys] of copies) {
    if (old.has(name) || !whole.includes(name)) {
      await Promise.all(keys.map((key) => bucket.remove(key)));
    }
  }
}

type StayAlone = (message: string) => Promise<void>;

async function oneAtATime<T>(
  wait: boolean,
  work: (stayAlone: StayAlone) => Promise<T>
) {
  const held = await db.$client.reserve();

  const release = async () => {
    await held`select pg_advisory_unlock_all()`;
    await held.release();
  };

  try {
    await held.unsafe(NOTICE_DEAD_CONNECTIONS);

    const [lock] = await held<{ free: boolean }[]>`
      select pg_try_advisory_lock(${RESTORE_LOCK}) as free
    `;

    if (!lock?.free) {
      if (!wait) {
        throw new Error('Another restore is still running');
      }

      console.log('Waiting for a restore that is still running');

      await held`select pg_advisory_lock(${RESTORE_LOCK})`;
    }

    return await work(async (message) => {
      await held`select`.catch(() => {
        throw new Error(message);
      });
    });
  } finally {
    await release().catch(report);
  }
}

async function flush(path: string) {
  const opened = await open(path);

  try {
    await opened.sync();
  } finally {
    await opened.close();
  }
}

function incoming() {
  return `${env.LAB_STORAGE_PATH}.restoring`;
}

async function copyIn(what: string, source: string) {
  const saved = join(source, 'lab.sqlite');

  await mkdir(dirname(incoming()), { recursive: true });

  try {
    await copyFile(saved, incoming());

    if ((await sumOf(saved)) !== (await sumOf(incoming()))) {
      throw new Error(`${what} failed: the copy is damaged`);
    }

    await check(what, incoming());
    await flush(incoming());
  } catch (error) {
    await rm(incoming(), { force: true });

    throw error;
  }
}

async function swapIn() {
  for (const suffix of ['-shm', '-wal']) {
    await rm(`${env.LAB_STORAGE_PATH}${suffix}`, { force: true });
  }

  await rename(incoming(), env.LAB_STORAGE_PATH);
  await flush(dirname(env.LAB_STORAGE_PATH));
  await settle();
}

async function settle() {
  await db.$client`comment on schema public is null`;
}

async function unfinished() {
  const [row] = await db.$client<{ name: string | null }[]>`
    select obj_description(to_regnamespace('public'), 'pg_namespace') as name
  `;

  return row?.name && NAME.test(row.name) ? row.name : undefined;
}

async function rawSums(chats: string) {
  const sums = await Promise.all(
    ['', '-wal'].map(async (suffix) =>
      existsSync(`${chats}${suffix}`) ? sumOf(`${chats}${suffix}`) : ''
    )
  );

  return sums.join(' ');
}

async function keepReplaced(folder: string) {
  if (!existsSync(env.LAB_STORAGE_PATH)) {
    return;
  }

  const replaced = (await readdir(folder))
    .filter((name) => name.startsWith('replaced-'))
    .map((name) => join(folder, name, 'lab.sqlite'));

  const kept = await Promise.all([incoming(), ...replaced].map(rawSums));

  if (!kept.includes(await rawSums(env.LAB_STORAGE_PATH))) {
    await add(folder, `replaced-${nameOf(new Date())}`, (partial) =>
      copyRawChats(join(partial, 'lab.sqlite'))
    );
  }
}

async function finishFrom(
  folder: string,
  source: string,
  stayAlone: StayAlone
) {
  if ((await sizesOf(source)).includes(0) || !(await isUnchanged(source))) {
    throw new DamagedError('The backup is damaged');
  }

  await copyIn('Reading the backup', source);
  await keepReplaced(folder);
  await stayAlone('Postgres stopped');
  await swapIn();
}

async function finish(folder: string, stayAlone: StayAlone) {
  const name = await unfinished();

  if (!name) {
    await rm(incoming(), { force: true });

    return undefined;
  }

  try {
    await finishFrom(folder, join(folder, name), stayAlone);

    return name;
  } catch (error) {
    if (error instanceof DamagedError) {
      await stayAlone('Postgres stopped');
      await settle();

      console.error(
        `Could not finish going back to ${name}, because that backup is missing or damaged. Lab keeps the chats it has`
      );

      return undefined;
    }

    const reason = error instanceof Error ? error.message : String(error);

    throw new Error(
      `Could not finish going back to ${name}: ${reason}. If the disk is full, free up space, and Lab finishes when it next starts. You can also go back to another backup with \`lab restore\``,
      { cause: error }
    );
  }
}

export function finishRestore(folder: string) {
  return oneAtATime(true, (stayAlone) => finish(folder, stayAlone));
}

async function replace(folder: string, name: string, stayAlone: StayAlone) {
  const source = join(folder, name);

  const workspace = await mkdtemp(join(tmpdir(), 'lab-restore-'));

  const script = join(workspace, 'lab.sql');

  try {
    await copyIn(READING, source);

    await run(READING, [
      'pg_restore',
      '--no-owner',
      `--file=${script}`,
      join(source, 'lab.dump'),
    ]);

    const saved = await setAside(folder);

    await stayAlone(
      'Nothing was changed, because Postgres stopped during the restore'
    );

    const failure = await run(
      'The restore',
      [
        'psql',
        '--single-transaction',
        '--set=ON_ERROR_STOP=1',
        `--command=${NOTICE_DEAD_CONNECTIONS}; ${EMPTY_POSTGRES}`,
        `--file=${script}`,
        `--command=comment on schema public is '${name}'`,
      ],
      connection()
    ).then(
      () => undefined,
      (error: Error) => error
    );

    if (failure && (await unfinished()) !== name) {
      throw failure;
    }

    await stayAlone(
      'Postgres stopped before the restore was done. Lab finishes it when it starts'
    );

    await swapIn();

    return saved;
  } finally {
    await rm(workspace, { force: true, recursive: true });
  }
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

  return oneAtATime(false, async (stayAlone) => {
    await finish(folder, stayAlone).catch(({ message }: Error) => {
      console.error(message);
    });

    return replace(folder, name, stayAlone);
  });
}

export function startBackups() {
  const folder = env.LAB_BACKUP_PATH;

  if (!folder) {
    return () => Promise.resolve();
  }

  const bucket = backupBucket();

  const stops = [
    every(POLL_MS, () => backUpDaily(folder), { immediately: true }),
    ...(bucket
      ? [every(POLL_MS, () => copyDaily(bucket, folder), { immediately: true })]
      : []),
  ];

  return async () => {
    await Promise.all(stops.map((stop) => stop()));
  };
}
