import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { expect, test } from 'bun:test';

import { agent } from '../../test/agent';
import { signIn } from '../../test/auth';
import { call, create, settle } from '../../test/client';
import { script } from '../../test/models';
import { person } from '../../test/people';
import { actAs } from '../account/auth';
import { db } from '../core/db';
import { env } from '../env';
import { offeredCommands } from '../http/offered';
import { coveredCommands, withheldCommands } from './command-tools';
import { tools } from './tools';

const missing = 'There is no such command. Call command_list to see them.';

function request() {
  return new Request(`${env.LAB_ORIGIN}/api/preferences`);
}

function named(text: string) {
  return [...text.matchAll(/^(\w+): /gm)].map(([, name]) => name);
}

test('every command is one an agent may run, has a tool, or says why not', async () => {
  const use = await agent(await signIn(), { control: true });

  const { commands } = await offeredCommands();

  const names: string[] = commands.map(({ name }) => name);

  const { text } = await use('command_list');

  const apart = [
    ...Object.keys(coveredCommands),
    ...Object.values(withheldCommands).flat(),
  ];

  const registered = new Array<string>();

  for (const register of tools) {
    register(
      {
        registerTool: (name: string) => registered.push(name),
      } as unknown as Parameters<typeof register>[0],
      {} as Parameters<typeof register>[1]
    );
  }

  expect({
    gone: apart.filter((name) => !names.includes(name)),
    listed: named(text),
    toolless: Object.values(coveredCommands).filter(
      (name) => !registered.includes(name)
    ),
    twice: apart.filter((name, i) => apart.indexOf(name) !== i),
  }).toEqual({
    // Before you add a command here, think about what could go wrong if a chat
    // or website talked an agent into running it.
    gone: [],
    listed: [
      'app_add_home',
      'app_delete',
      'app_leave',
      'app_list',
      'app_remove_home',
      'app_rename',
      'chat_compact',
      'chat_retry',
      'chat_stop',

      'connector_delete',
      'connector_list',
      'connector_reconnect',
      'connector_rename',
      'connector_turn_off',
      'library_list',
      'library_search',
      'memory_clear_instructions',
      'memory_ignore_chats',
      'memory_instruct',

      'setting_code_font',
      'setting_computer',
      'setting_follow_up',
      'setting_font',
      'setting_font_size',
      'setting_hide_line_numbers',
      'setting_list',
      'setting_name',
      'setting_reset_computer',
      'setting_show_line_numbers',
      'setting_sort_chats',
      'setting_stop_computer',
      'setting_theme',
      'trash_empty',
      'usage_budget',
      'usage_list',
    ],
    toolless: [],
    twice: [],
  });
});

test('an agent with full control runs commands as its person', async () => {
  const headers = await signIn();

  const run = await agent(headers, { control: true });

  const answers = [
    await run('command_run', {
      command: 'setting_theme',
      values: { theme: 'dark' },
    }),
    await run('command_run', { command: 'setting_theme' }),
    await run('command_run', {
      command: 'setting_theme',
      values: { size: 1, theme: 'dark' },
    }),
    await run('command_run', {
      command: 'setting_theme',
      values: { theme: 'foo' },
    }),
    await run('command_run', {
      command: 'library_search',
      values: { words: 'foo' },
    }),
    await run('command_run', {
      command: 'app_delete',
      values: { app: 'foo', chat: 2_000_000_000 },
    }),
    await run('command_run', {
      command: 'setting_network',
      values: { choice: 'any' },
    }),
    await run('command_run', { command: 'person_list' }),
    await run('command_run', { command: 'foo' }),
  ];

  const { body } = await call(headers, 'GET', '/preferences');

  expect({
    answers: answers.map(({ isError, text }) => [
      isError,
      text.split('\n')[0]?.trim(),
    ]),
    theme: body.preferences.theme,
  }).toEqual({
    answers: [
      [false, 'Setting       Now'],
      [true, 'setting_theme needs theme'],
      [true, 'setting_theme takes no size'],
      [true, 'Invalid option: expected one of "system"|"light"|"dark"'],
      [false, 'Nothing found'],
      [true, 'Conversation not found'],
      [true, missing],
      [true, missing],
      [true, missing],
    ],
    theme: 'dark',
  });
});

test('commands take values however an agent writes them', async () => {
  const headers = await signIn();

  const run = await agent(headers, { control: true });

  const apps = async (app: number | string) =>
    run('command_run', {
      command: 'app_leave',
      values: { app, chat: 2_000_000_000 },
    });

  const sizes = [];

  for (const size of ['16', '', 'foo']) {
    sizes.push(
      await run('command_run', {
        command: 'setting_font_size',
        values: { size },
      })
    );
  }

  const answers = [
    ...sizes,
    await run('command_run', {
      command: 'setting_name',
      values: { name: 2048 },
    }),
    await run('command_run', {
      command: 'memory_instruct',
      values: { instructions: '' },
    }),
    await apps('..'),
    await apps('.'),
    await apps('a'.repeat(1_000)),
    await apps('../foo?bar#baz'),
  ];

  expect(
    answers.map(({ isError, text }) => [isError, text.split('\n')[0]?.trim()])
  ).toEqual([
    [false, 'Setting       Now'],
    [true, 'size has to be a number'],
    [true, 'size has to be a number'],
    [false, 'Your name is now 2048'],
    [true, 'instructions can’t be empty'],
    [true, 'There is no such app'],
    [true, 'There is no such app'],
    [true, 'There is no such app'],
    [true, 'Invalid string: must match pattern /^[a-z0-9-]{1,40}$/'],
  ]);
});

test('an agent reads the instructions it can change', async () => {
  const run = await agent(await signIn(), { control: true });

  const before = await run('memory_list');

  await run('command_run', {
    command: 'memory_instruct',
    values: { instructions: 'foo bar' },
  });

  expect([before, await run('memory_list')].map(({ text }) => text)).toEqual([
    'No memories yet.\n\nNo instructions for every chat.\n\nLab doesn’t look at the user’s other chats.',
    'No memories yet.\n\nInstructions for every chat:\nfoo bar\n\nLab doesn’t look at the user’s other chats.',
  ]);
});

test('commands name the tools and commands an agent has', async () => {
  const run = await agent(await signIn(), { control: true });

  const { text } = await run('command_list');

  expect({
    compact: /^chat_compact: [^]*?(?=\n\w)/m.exec(text)?.[0],
    leave: /^app_leave: [^]*?(?=\n\w)/m.exec(text)?.[0],
    terminal: [...text.matchAll(/`(?:lab |--)[^`]*`/g)].map(([typed]) => typed),
  }).toEqual({
    compact:
      'chat_compact: Sum up a long chat, so Lab has less to read.\n  chat (a whole number): Number of the chat, from chat_list',
    leave:
      'app_leave: Leave an app someone shared with you. Ask the user first. You can’t open it again unless they share it with you again.\n  chat (a whole number): Number of the chat it is in, from app_list\n  app (text): Name of the app, from app_list',
    terminal: [],
  });
});

test('an agent retries an answer that failed', async () => {
  const headers = await signIn();

  script(
    fauxAssistantMessage('', { errorMessage: 'foo', stopReason: 'error' })
  );

  const id = await create(headers);

  await settle(id);

  script(fauxAssistantMessage('bar'));

  const run = await agent(headers, { control: true });

  const retried = await run('command_run', {
    command: 'chat_retry',
    values: { chat: id },
  });

  await settle(id);

  expect(retried).toEqual({
    isError: false,
    text: 'Trying again. Run trace_read to see it.',
  });
});

test('an agent can’t use commands in shared chats', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const {
    body: { id },
  } = await call(owner.headers, 'POST', '/conversations', {
    content: 'foo',
    people: [member.id],
  });

  await settle(id);

  const answers = [];

  for (const { headers } of [owner, member]) {
    const run = await agent(headers, { control: true });

    for (const command of ['chat_compact', 'chat_retry', 'chat_stop']) {
      answers.push(await run('command_run', { command, values: { chat: id } }));
      answers.push(
        await run('command_run', { command, values: { chat: String(id) } })
      );
    }
  }

  expect(new Set(answers.map(({ text }) => text))).toEqual(
    new Set(['Chat not found'])
  );
});

test('commands need full control', async () => {
  const use = await agent(await signIn(), { changes: true });

  const refused = {
    isError: true,
    text: expect.stringMatching(/^This agent doesn’t have full control of Lab/),
  };

  expect([
    await use('command_list'),
    await use('command_run', {
      command: 'setting_theme',
      values: { theme: 'dark' },
    }),
  ]).toEqual([refused, refused]);
});

test('only Lab itself can act for someone without their sign-in', async () => {
  const headers = await signIn();

  const {
    body: { user },
  } = await call(headers, 'GET', '/auth/get-session');

  const { app } = await offeredCommands();

  const known = actAs(user, request());

  const answers = await Promise.all(
    [known, new Request(known), known.clone(), request()].map(async (sent) =>
      app.fetch(sent)
    )
  );

  await db
    .insert(schema.workspaceMember)
    .values({ email: user.email.toLowerCase(), suspendedAt: new Date() })
    .onConflictDoUpdate({
      set: { suspendedAt: new Date() },
      target: schema.workspaceMember.email,
    });

  const suspended = await app.fetch(actAs(user, request()));

  expect([...answers, suspended].map(({ status }) => status)).toEqual([
    200, 401, 401, 401, 403,
  ]);
});
