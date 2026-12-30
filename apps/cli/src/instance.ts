import { statfs } from 'node:fs/promises';
import { dirname } from 'node:path';

import type { Commands } from './command';
import { columns, dollars, table, time } from './format';
import { type Lab, NOT_RUNNING, call, server } from './lab';

const DAY_MS = 86_400_000;

const GIGABYTE = 1_000_000_000;

const LOW_SPACE = 5 * GIGABYTE;

async function backupFolder() {
  const { env } = await server();

  if (!env.LAB_BACKUP_PATH) {
    throw new Error('Set `LAB_BACKUP_PATH` to the folder to keep backups in');
  }

  return env.LAB_BACKUP_PATH;
}

async function newestBackup() {
  const { dateOf, listBackups } = await server();

  const [name] = await listBackups(await backupFolder());

  return name === undefined ? undefined : dateOf(name);
}

async function checkModel(lab: Lab) {
  const api = await lab.api();

  const { default: usual } = await call(api.models.$get());

  if (!usual) {
    throw new Error(
      'No model is connected. Run `./lab providers connect local` to use your own, or `./lab providers --all` for others.'
    );
  }

  return `New chats use ${usual.provider}/${usual.id}`;
}

async function checkBackups() {
  const newest = await newestBackup();

  if (!newest || Date.now() - newest.getTime() > 2 * DAY_MS) {
    throw new Error(
      'There is no backup from the last two days. Run `./lab backup`.'
    );
  }

  return `The last backup is from ${time(newest.toISOString(), 'UTC')} UTC`;
}

async function checkSpace() {
  const { env } = await server();

  const { bavail, bsize } = await statfs(dirname(env.LAB_STORAGE_PATH));

  const free = bavail * bsize;

  const size = `${Math.floor(free / GIGABYTE)} GB`;

  if (free < LOW_SPACE) {
    throw new Error(`Only ${size} of disk space is left`);
  }

  return `${size} of disk space is left`;
}

async function checkAddress() {
  const { env } = await server();

  const { hostname, origin, protocol } = new URL(env.LAB_ORIGIN);

  if (protocol === 'http:' && hostname !== 'localhost') {
    throw new Error(
      `People open Lab at ${origin}. Notifications and dictation need an address that starts with https.`
    );
  }

  return `People open Lab at ${origin}`;
}

async function checkComputer(lab: Lab) {
  const api = await lab.api();

  const { provider } = await call(api.computer.$get());

  if (!provider) {
    return 'Lab has no computer to run code on, which is optional';
  }

  await call(api.computer.cloud.$get());

  return 'Lab can reach its computer';
}

const checks: ((lab: Lab) => Promise<string>)[] = [
  async (lab) => {
    if (await lab.healthy()) {
      return 'Lab is running';
    }

    throw new Error(NOT_RUNNING);
  },
  checkModel,
  checkComputer,
  checkAddress,
  checkBackups,
  checkSpace,
];

export const instance = {
  status: {
    run: async ({ lab }) => {
      const { env } = await server();

      const api = await lab.api();

      const [models, { people }] = await Promise.all([
        call(api.models.$get()),
        call(api.people.$get()),
      ]);

      const { default: usual } = models;

      const newest = env.LAB_BACKUP_PATH ? await newestBackup() : undefined;

      const spent = people.reduce((total, person) => total + person.spent, 0);

      return columns([
        ['Version', process.env.LAB_VERSION ?? env.RAILWAY_GIT_COMMIT_SHA],
        ['Address', new URL(env.LAB_ORIGIN).origin],
        ['Default model', usual ? `${usual.provider}/${usual.id}` : 'None'],
        ['People', String(people.length)],
        ['Spent this month', dollars(spent)],
        [
          'Last backup',
          newest ? `${time(newest.toISOString(), 'UTC')} UTC` : 'None',
        ],
      ]);
    },
    summary: 'See the version, address and default model',
  },
  doctor: {
    run: async function* ({ lab }) {
      let problems = 0;

      for (const check of checks) {
        try {
          yield `ok       ${await check(lab)}\n`;
        } catch (error) {
          problems += 1;

          yield `problem  ${error instanceof Error ? error.message : String(error)}\n`;
        }
      }

      if (problems > 0) {
        throw new Error(
          problems === 1 ? 'Found 1 problem' : `Found ${problems} problems`
        );
      }
    },
    summary: 'Check that everything works, and how to fix what doesn’t',
  },
  backup: {
    flags: { 'before-update': true },
    run: async ({ flags }) => {
      const { backUp, backUpBeforeUpdate, env } = await server();

      if (flags['before-update']) {
        const saved =
          env.LAB_BACKUP_PATH &&
          (await backUpBeforeUpdate(env.LAB_BACKUP_PATH));

        return saved ? `Saved the backup ${saved}` : '';
      }

      return `Saved the backup ${await backUp(await backupFolder())}`;
    },
    summary: 'Back up Lab now',
  },
  backups: {
    run: async () => {
      const { listBackups } = await server();

      const names = await listBackups(await backupFolder());

      return names.toReversed().join('\n') || 'No backups yet';
    },
    summary: 'See your backups, the newest last',
  },
  'restore BACKUP': {
    run: async ({ args: [name = ''], lab }) => {
      if (await lab.healthy()) {
        throw new Error('Stop Lab before you restore a backup');
      }

      const { restore } = await server();

      const saved = await restore(await backupFolder(), name);

      return `Restored ${name}. What was there before is in ${saved}`;
    },
    summary: 'Go back to a backup',
  },
  usage: {
    flags: { days: 'COUNT' },
    run: async ({ flags: { days }, lab }) => {
      const api = await lab.api();

      const { models, summary } = await call(
        api.usage.$get({
          query: { days: typeof days === 'string' ? days : '30' },
        })
      );

      const rows = [
        ...models.map((row) => ({ ...row, label: row.name })),
        ...(summary && models.length > 0
          ? [{ ...summary, label: 'Total' }]
          : []),
      ];

      return table(
        ['Model', 'Answers', 'Tokens in', 'Tokens out', 'Cost'],
        rows.map(({ cost, input, label, output, responses }) => [
          label,
          responses.toLocaleString('en-US'),
          input.toLocaleString('en-US'),
          output.toLocaleString('en-US'),
          dollars(cost),
        ]),
        'Nothing used yet'
      );
    },
    summary: 'See what your chats used in the last 30 days',
  },
} satisfies Commands;
