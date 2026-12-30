import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { env } from '@lab/server/terminal';
import { beforeEach, expect, test } from 'bun:test';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { signInAdmin } from '../../server/test/auth';
import { answered, call, chat, send, settle } from '../../server/test/client';
import { script, toolCall } from '../../server/test/models';
import { run } from './cli';
import { openLab } from './lab';

let admin = new Headers();

beforeEach(async () => {
  admin = await signInAdmin();
});

async function output(
  argv: string[],
  { answers = [], input = '' }: { answers?: string[]; input?: string } = {}
) {
  const replies = [...answers];

  const lab = openLab({
    ask: () => Promise.resolve(replies.shift() ?? ''),
    input: () => Promise.resolve(input),
    send,
  });

  let text = '';

  try {
    for await (const chunk of run(argv, lab)) {
      text += chunk;
    }
  } finally {
    await lab.end();
  }

  return text;
}

function problem(...argv: string[]) {
  return output(argv).catch((error: Error) => error.message);
}

test('commands explain what they need', async () => {
  expect({
    extra: await problem('chats', 'foo'),
    flag: await problem('ask', 'foo', '--bar'),
    help: await output(['chats', 'read', '--help']),
    missing: await problem('people', 'invite'),
    number: await problem('chats', 'read', 'foo'),
    unknown: await problem('foo'),
  }).toEqual({
    extra: 'Usage: ./lab chats [--limit COUNT]',
    flag: 'Usage: ./lab ask MESSAGE... [--chat CHAT] [--model MODEL]',
    help: 'Read a chat\n\nUsage: ./lab chats read CHAT',
    missing: 'Usage: ./lab people invite EMAIL',
    number: 'foo isn’t a number. Lists show the number of each one.',
    unknown: 'There is no command foo. Run `./lab help` to see them all.',
  });
});

test('help lists every group', async () => {
  const lines = (await output([])).split('\n');

  expect(lines.filter((line) => /^\w/.test(line))).toEqual([
    'Chats',
    'Schedules',
    'People',
    'Models',
    'Lab',
  ]);
});

test('asking prints the answer and can carry on in the same chat', async () => {
  script(fauxAssistantMessage('bar'), fauxAssistantMessage('qux'));

  const first = await output(['ask', 'foo']);

  const [, id = ''] = /\/c\/(\d+)$/.exec(first) ?? [];

  const second = await output(['ask', '--chat', id, 'baz', '-'], {
    input: 'bob',
  });

  await settle();

  expect({ first, read: await output(['chats', 'read', id]), second }).toEqual({
    first: `bar\n\nhttp://localhost:3000/c/${id}`,
    read: `You: foo\n\nLab: bar\n\nYou: baz\n\nbob\n\nLab: qux\n\nhttp://localhost:3000/c/${id}`,
    second: `qux\n\nhttp://localhost:3000/c/${id}`,
  });
});

test('asking says why there is no answer', async () => {
  script(
    fauxAssistantMessage('', { errorMessage: 'bar', stopReason: 'error' })
  );

  await expect(output(['ask', 'foo'])).rejects.toThrow(
    'Lab couldn’t finish the answer: bar'
  );
});

test('chats can be listed, searched and deleted', async () => {
  const id = await chat(admin, { content: 'corge' });

  await call(admin, 'PATCH', `/conversations/${id}`, { title: 'foo' });

  const found = await output(['search', 'corge']);

  await output(['chats', 'delete', String(id)]);

  expect({
    found: found.split('\n').map((line) => line.split(/ {2,}/)),
    left: await output(['search', 'corge']),
  }).toEqual({
    found: [
      ['Chat', 'Title', 'Match'],
      [String(id), 'foo', 'corge'],
    ],
    left: 'No chats match',
  });
});

test('people can be invited, given a link and removed', async () => {
  Object.assign(env, { GOOGLE_CLIENT_ID: undefined });

  const invited = await output(['people', 'invite', 'bar@example.com']);

  const own = await output(['people', 'link']);

  const list = await output(['people']);

  expect({
    invited: invited.replace(/#\S+/, '#'),
    list: list.split('\n').at(-1)?.split(/ {2,}/),
    own: own.replace(/#.+$/, '#'),
    removed: await output(['people', 'remove', 'bar@example.com']),
  }).toEqual({
    invited:
      'Invited bar@example.com. Send them this link, which works for 7 days:\nhttp://localhost:3000/set-password#\n\nThis link opens only on the computer Lab runs on. To let others in, give Lab an address first, then make a new link: https://github.com/terror/lab/blob/master/docs/running/address.md',
    list: ['bar@example.com', 'Invited'],
    own: 'Open this link to choose a password. It works for 7 days:\nhttp://localhost:3000/set-password#',
    removed: 'Canceled the invite for bar@example.com',
  });

  await expect(
    output(['people', 'suspend', 'bar@example.com'])
  ).rejects.toThrow(
    'bar@example.com isn’t in that list. Run `./lab people` to see who is.'
  );
});

test('providers ask for what they need and the default model can change', async () => {
  const connected = await output(['providers', 'connect', 'exa'], {
    answers: ['foo'],
  });

  const listed = await output(['providers']);

  const model = 'vercel-ai-gateway/anthropic/claude-haiku-5.5';

  await output(['models', 'default', model]);

  const models = await output(['models']);

  expect({
    connected,
    disconnected: await output(['providers', 'disconnect', 'exa']),
    listed: listed.split('\n').map((line) => line.split(/ {2,}/)),
    usual: models
      .split('\n')
      .find((line) => line.endsWith('Default'))
      ?.split(' ')[0],
  }).toEqual({
    connected: 'Connected Exa',
    disconnected: 'Disconnected Exa',
    listed: [
      ['Provider', 'Name', 'For'],
      ['exa', 'Exa', 'Web search', 'Connected'],
    ],
    usual: model,
  });
});

test('scheduled tasks can be paused and resumed', async () => {
  script(
    toolCall(
      'schedule_create',
      {
        cron: '0 9 * * *',
        description: 'bar',
        prompt: 'baz',
        title: 'foo',
      },
      'bob'
    ),
    fauxAssistantMessage('qux')
  );

  await answered(admin, [['bob', 'approved']]);

  const { body } = await call(admin, 'GET', '/schedules');

  const id = String(body.tasks[0].id);

  const paused = await output(['schedules', 'pause', id]);

  const listed = await output(['schedules']);

  expect({
    listed: listed.split('\n').at(-1)?.split(/ {2,}/),
    paused,
    resumed: await output(['schedules', 'resume', id]),
  }).toEqual({
    listed: [id, 'foo', 'bar', 'Paused'],
    paused: 'Paused foo',
    resumed: 'Resumed foo',
  });
});

test('backups are listed oldest first and need Lab stopped to restore', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'lab-backups-'));

  const names = ['2026-01-02T03-04-05.678Z', '2026-01-03T03-04-05.678Z'];

  for (const name of names) {
    await mkdir(join(folder, name));
  }

  env.LAB_BACKUP_PATH = folder;

  expect(await output(['backups'])).toBe(names.join('\n'));

  await expect(output(['restore', 'foo'])).rejects.toThrow(
    'Stop Lab before you restore a backup'
  );

  await expect(output(['doctor'])).rejects.toThrow(/^Found \d problems?$/);
});
