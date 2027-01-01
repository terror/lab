import { mcpDescriptions } from '@lab/harness';
import { HTTPException } from 'hono/http-exception';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { z } from 'zod';

import { type User, actAs } from '../account/auth';
import { toConversationId } from '../core/ids';
import { isShared } from '../core/records';
import { isInSharedChat } from '../documents/service';
import { env } from '../env';
import { COMMAND_HEADER } from '../http/command';
import { found } from '../http/found';
import { offeredCommands } from '../http/offered';
import { operations } from './operations';
import { tool } from './tool';

const PATH_LENGTH = 200;

// Before you add a command here, think about what could go wrong if a chat or
// website talked an agent into running it. One in none of these lists stays
// hidden from agents.
export const allowedCommands: ReadonlySet<string> = new Set([
  'app_add_home',
  'app_delete',
  'app_go_back',
  'app_leave',
  'app_list',
  'app_move',
  'app_people',
  'app_remove_home',
  'app_rename',
  'app_take_out',
  'app_versions',
  'chat_compact',
  'chat_retry',
  'chat_stop',
  'chat_think',
  'connector_block',
  'connector_delete',
  'connector_list',
  'connector_reconnect',
  'connector_rename',
  'connector_services',
  'connector_tools',
  'connector_turn_off',
  'document_go_back',
  'document_list',
  'document_versions',
  'library_list',
  'library_search',
  'memory_clear_instructions',
  'memory_ignore_chats',
  'memory_instruct',
  'memory_keep_merged',
  'memory_undo_merged',
  'project_add_file',
  'sdk_get',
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
]);

export const coveredCommands: Readonly<Record<string, string>> = {
  ...Object.fromEntries(
    operations.flatMap(({ commands, name }) =>
      name ? commands.map((command) => [command, name]) : []
    )
  ),
  chat_answer: 'chat_answer',
  chat_delete: 'chat_delete',
  chat_list: 'chat_list',
  chat_move: 'chat_move',
  chat_pin: 'chat_pin',
  chat_purge: 'trash_purge',
  chat_question: 'chat_wait',
  chat_rename: 'chat_rename',
  chat_restore: 'trash_restore',
  chat_take_out: 'chat_move',
  chat_unpin: 'chat_pin',
  memory_add: 'remember',
  memory_edit: 'memory_update',
  memory_forget: 'forget',
  memory_list: 'memory_list',
  project_create: 'project_create',
  project_delete: 'project_delete',
  project_delete_file: 'project_file_delete',
  project_files: 'project_file_list',
  project_instruct: 'project_update',
  project_list: 'project_list',
  project_purge: 'trash_purge',
  project_rename: 'project_update',
  project_restore: 'trash_restore',
  schedule_list: 'schedule_list',
  skill_create: 'skill_create',
  skill_delete: 'skill_delete',
  skill_describe: 'skill_update',
  skill_edit: 'skill_update',
  skill_list: 'skill_list',
  skill_rename: 'skill_update',
  trash_list: 'trash_list',
};

export const withheldCommands: Readonly<Record<string, readonly string[]>> = {
  ...Object.fromEntries(
    operations.flatMap(({ commands, withheld }) =>
      withheld ? [[withheld, commands]] : []
    )
  ),
  'A limit an agent can lift is none': [
    'usage_remove_budget',
    'usage_set_budget',
  ],
  'Only people decide who reads a chat or uses an app': [
    'app_share',
    'app_unshare',
    'chat_share',
    'chat_unshare',
  ],
  'A copy would show what is in a shared chat, or look like one of the person’s own':
    ['app_copy', 'chat_fork'],
  'Only people decide what Lab may look at': ['memory_use_chats'],
  'Only people decide which models Lab uses': [
    'model_all',
    'model_allow',
    'model_allow_all',
    'model_block',
    'model_images',
    'model_use_for_images',
  ],
  'Only people decide who uses Lab': [
    'person_limit',
    'person_list',
    'person_purge',
    'person_remove',
    'person_restore',
    'person_suspend',
  ],
  'Shared chats stay out of what an agent can read': [
    'chat_leave',
    'chat_search',
    'chat_shared',
    'schedule_runs',
  ],
  'Something an agent read could use it to send things out': [
    'connector_add',
    'connector_allow',
    'connector_ask',
    'chat_model',
    'connector_turn_on',
    'setting_network',
  ],
};

const withheld = new Set(Object.values(withheldCommands).flat());

type Command = Awaited<ReturnType<typeof offeredCommands>>['commands'][number];

async function runnable() {
  const { app, commands } = await offeredCommands();

  return {
    app,
    commands: commands.filter(({ name }) => allowedCommands.has(name)),
    // Commands say what to type in a terminal, so an agent is told the tool or
    // command that does the same.
    reword: (text: string) => reworded(text, commands),
  };
}

const ownCommands = [
  { command: ['chats', 'read'], name: 'trace_read' },
  { command: ['models'], name: 'model_list' },
];

function reworded(text: string, commands: readonly Command[]) {
  return text
    .replaceAll(/( or )?`lab ([^`]+)`/g, (typed, or: string = '', words) => {
      const same = [...ownCommands, ...commands]
        .filter(({ command }) =>
          `${words} `.startsWith(`${command.join(' ')} `)
        )
        .toSorted((a, b) => b.command.length - a.command.length)[0];

      if (!same) {
        return typed;
      }

      return withheld.has(same.name) && or
        ? ''
        : `${or}${coveredCommands[same.name] ?? same.name}`;
    })
    .replaceAll(/`--(\w+) (\w+)`/g, '$1 $2');
}

const kinds: Readonly<Record<string, string>> = {
  integer: 'a whole number',
  number: 'a number',
  string: 'text',
};

function describe({ about, asks, name, parameters }: Command) {
  return [
    `${name}: ${about}.`,
    asks ? ` Ask the user first. ${asks}` : '',
    ...parameters.map(
      ({ about: what, default: usual, kind, name: parameter }) =>
        `\n  ${parameter} (${kinds[kind] ?? kind}${usual === null ? '' : `, ${usual} if left out`}): ${what}`
    ),
  ].join('');
}

type Values = Readonly<Record<string, number | string>>;

type Parameter = Command['parameters'][number];

function valueOf({ kind, name, place }: Parameter, value: number | string) {
  if (kind !== 'string') {
    const number =
      typeof value === 'string' && !value.trim() ? NaN : Number(value);

    if (!Number.isFinite(number)) {
      throw new HTTPException(400, { message: `${name} has to be a number` });
    }

    return number;
  }

  const text = String(value);

  if (!text) {
    throw new HTTPException(400, { message: `${name} can’t be empty` });
  }

  // An address drops these, so they would lead to something else.
  if (
    place === 'path' &&
    (/^\.{1,2}$/.test(text) || text.length > PATH_LENGTH)
  ) {
    throw new HTTPException(400, { message: `There is no such ${name}` });
  }

  return text;
}

function requestFor(command: Command, values: Values) {
  const { method, name, parameters, path, set } = command;

  const unknown = Object.keys(values).find(
    (given) => !parameters.some((parameter) => parameter.name === given)
  );

  if (unknown !== undefined) {
    throw new HTTPException(400, { message: `${name} takes no ${unknown}` });
  }

  const given = parameters.map((parameter) => {
    const value = values[parameter.name] ?? parameter.default;

    if (value === null) {
      throw new HTTPException(400, {
        message: `${name} needs ${parameter.name}`,
      });
    }

    return { ...parameter, value: valueOf(parameter, value) };
  });

  const filled = given
    .filter(({ place }) => place === 'path')
    .reduce(
      (address, { field, value }) =>
        address.replace(`{${field}}`, encodeURIComponent(String(value))),
      path
    );

  const url = new URL(`/api/${filled}`, env.LAB_ORIGIN);

  for (const { field, place, value } of given) {
    if (place === 'query') {
      url.searchParams.set(field, String(value));
    }
  }

  const body = {
    ...set,
    ...Object.fromEntries(
      given
        .filter(({ place }) => place === 'body')
        .map(({ field, value }) => [field, value])
    ),
  };

  return new Request(url.href, {
    ...(method !== 'GET' && { body: JSON.stringify(body) }),
    headers: { [COMMAND_HEADER]: name, 'content-type': 'application/json' },
    method,
  });
}

const refusal = z.object({ error: z.string() });

async function checkPrivate(name: string, values: Values) {
  const chat = Number(values.chat);

  if (
    /^(chat|document)_/.test(name) &&
    Number.isSafeInteger(chat) &&
    (await isShared(toConversationId(chat)))
  ) {
    throw new HTTPException(404, { message: 'Chat not found' });
  }

  const document = z.uuid().safeParse(values.document);

  if (document.success && (await isInSharedChat(document.data))) {
    throw new HTTPException(404, { message: 'Document not found' });
  }
}

async function run(user: User, name: string, values: Values) {
  const { app, commands, reword } = await runnable();

  const command = found(
    commands.find((candidate) => candidate.name === name),
    'There is no such command. Call command_list to see them.'
  );

  await checkPrivate(name, values);

  const response = await app.fetch(actAs(user, requestFor(command, values)));

  if (!response.ok) {
    throw new HTTPException(response.status as ContentfulStatusCode, {
      message: reword(refusal.parse(await response.json()).error),
    });
  }

  const text = await response.text();

  // What the others say can hold people's own words, which have to stay as is.
  return name === 'chat_retry' ? reword(text) : text;
}

const commandList = tool({
  effect: 'read',
  description: mcpDescriptions.commandList,
  input: z.object({}),
  name: 'command_list',
  run: async () => {
    const { commands, reword } = await runnable();

    return reword(commands.map(describe).join('\n'));
  },
});

const commandRun = tool({
  effect: 'remove',
  description: mcpDescriptions.commandRun,
  input: z.object({
    command: z.string().describe('Its name, such as app_rename.'),
    values: z
      .record(z.string(), z.union([z.number(), z.string()]))
      .default({})
      .describe('What it takes, by name, such as {"chat": 12}.'),
  }),
  name: 'command_run',
  run: async ({ user }, { command, values }) => run(user, command, values),
});

export const commandTools = [commandList, commandRun];
