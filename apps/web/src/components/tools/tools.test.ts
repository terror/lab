import { readDetails, toolNames } from '@lab/server/schemas';
import { expect, test } from 'vitest';

import { stepTitle, toolRenderer } from './';
import { issueLines } from './errors';
import { failedTitle } from './format';

function line(
  name: string,
  active: boolean,
  args: Record<string, unknown> = {},
  details?: unknown
) {
  const renderer = toolRenderer(name);

  const view = {
    active,
    args,
    callId: 'bar',
    details,
    history: [],
    output: '',
  };

  return [renderer.title(view), renderer.summary?.(view)];
}

test('tools describe themselves while running and when done', () => {
  expect([
    line('chat_search', true, {}),
    line('chat_search', true, { query: 'foo' }),
    line('chat_search', false, { query: 'foo' }, { count: 2, matches: [] }),
    line(
      'chat_read',
      false,
      {},
      { end: 3, id: 1, passage: 'bar', start: 0, title: 'foo', total: 3 }
    ),
    line(
      'codemode',
      false,
      {},
      { calls: [{ args: '{}', id: 1, name: 'foo', status: 'ok' }] }
    ),
    line('delegate', true, { tasks: [{ title: 'foo' }, { title: 'bar' }] }),
    line(
      'delegate',
      false,
      {},
      {
        subagents: [
          { status: 'done', title: 'foo' },
          { status: 'failed', title: 'bar' },
        ],
      }
    ),
    line('library_search', false, { query: 'foo' }, { count: 1 }),
    line(
      'library_read',
      false,
      {},
      { end: 4, id: 1, name: 'foo', start: 2, total: 9 }
    ),
    line('memory_read', false, { id: 'bar' }, { id: 'bar', text: 'foo' }),
    line('memory_update', true),
    line('memory_update', false, { id: 'bar' }, { id: 'bar', text: 'foo' }),
    line('remember', false, { text: 'foo' }),
    line('forget', true),
    line('forget', false, { id: 'bar' }, { id: 'bar', text: 'foo' }),
    line('forget', false, { id: 'bar' }, { id: 'bar' }),
    line('skill_create', true),
    line(
      'skill_read',
      false,
      { id: 'bar' },
      {
        createdAt: 1,
        description: 'baz',
        id: 'bar',
        instructions: 'qux',
        name: 'foo',
        updatedAt: 1,
      }
    ),
    line('skill_delete', false, { id: 'bar' }),
    line('web_search', false, { query: 'foo' }, { count: 2, results: [] }),
    line(
      'web_fetch',
      false,
      {},
      {
        domain: 'bar.com',
        end: 3,
        passage: 'baz',
        start: 0,
        title: 'foo',
        total: 3,
        url: 'https://bar.com',
      }
    ),
    line('ask_user', true),
    line('plan_update', true),
    line('plan_update', false),
    line('project_create', false),
    line(
      'sandbox_exec',
      false,
      { command: 'ls\npwd' },
      { durationMs: 1500, exitCode: 0 }
    ),
    line(
      'sandbox_edit',
      false,
      { path: 'bar.txt' },
      { path: 'bar.txt', size: 3 }
    ),
    line(
      'sandbox_search',
      false,
      { computer: 'mac', pattern: 'foo' },
      { count: 2, path: 'bar' }
    ),
    line(
      'sandbox_write',
      false,
      { path: 'bar.txt' },
      { path: 'bar.txt', size: 3 }
    ),
    line(
      'sandbox_save',
      false,
      {},
      { mimeType: 'text/csv', name: 'bar.csv', size: 3, uploadId: 'baz' }
    ),
    line('image_generate', true, { images: [1] }),
    line(
      'image_generate',
      false,
      {},
      { mimeType: 'image/png', name: 'foo.png', size: 3, uploadId: 'baz' }
    ),
    line(
      'schedule_create',
      false,
      {},
      {
        task: {
          conversationId: null,
          cron: '0 9 * * *',
          description: 'bar',
          enabled: true,
          id: 1,
          lastRunAt: null,
          nextRunAt: null,
          prompt: 'baz',
          timezone: 'UTC',
          title: 'foo',
        },
      }
    ),
    line('foo', false),
    line('tool_search', true),
    line('mcp__foo__bar', false),
  ]).toEqual([
    ['Looking through your chats', undefined],
    ['Searching your chats for “foo”', undefined],
    ['Searched your chats for “foo”', '2 chats'],
    ['Read “foo”', '3 characters'],
    ['Ran a script', '1 tool call'],
    ['Delegating work', undefined],
    ['Delegated work', undefined],
    ['Searched your library for “foo”', '1 file'],
    ['Read foo', 'characters 2–4 of 9'],
    ['Read a memory', undefined],
    ['Updating a memory', undefined],
    ['Updated a memory', undefined],
    ['Saved a memory', undefined],
    ['Forgetting a memory', undefined],
    ['Forgot a memory', undefined],
    ['Forgot a memory', undefined],
    ['Creating a skill', undefined],
    ['Read the “foo” skill', undefined],
    ['Deleted a skill', undefined],
    ['Searched the web for “foo”', '2 results'],
    ['Read “foo”', 'bar.com'],
    ['Asking you a question', undefined],
    ['Updating the plan', undefined],
    ['Updated the plan', undefined],
    ['Created a project', undefined],
    ['Ran ls', 'exit 0 · 1.5s'],
    ['Edited bar.txt', '3 B'],
    ['Searched files for “foo” on your Mac', '2 results'],
    ['Wrote bar.txt', '3 B'],
    ['Saved bar.csv to your library', undefined],
    ['Editing an image', undefined],
    ['Created foo.png', undefined],
    ['Scheduled “foo”', undefined],
    ['Ran foo', undefined],
    ['Finding tools', undefined],
    ['Used bar from foo', undefined],
  ]);
});

function declined(name: string) {
  return stepTitle(
    name,
    {
      active: false,
      args: {},
      callId: 'bar',
      details: {
        approval: { action: 'foo', decision: 'denied', summary: [] },
      },
      history: [],
      output: '',
    },
    'done'
  );
}

test('a tool the user declined says what it didn’t do', () => {
  expect([
    declined('connector_add'),
    declined('connector_remove'),
    declined('connector_update'),
    declined('forget'),
    declined('mcp__foo__bar'),
    declined('project_update'),
    declined('sandbox_edit'),
    declined('sandbox_exec'),
    declined('sandbox_upload'),
    declined('sandbox_write'),
    declined('schedule_create'),
    declined('schedule_delete'),
    declined('schedule_update'),
    declined('skill_create'),
    declined('skill_delete'),
    declined('skill_update'),
    declined('trash_purge'),
  ]).toEqual([
    'Didn’t add a connector',
    'Didn’t remove a connector',
    'Didn’t turn on a connector',
    'Didn’t forget a memory',
    'Didn’t use bar from foo',
    'Didn’t change a project',
    'Didn’t edit a file',
    'Didn’t run a command',
    'Didn’t copy a library file',
    'Didn’t write a file',
    'Didn’t schedule a task',
    'Didn’t delete a scheduled task',
    'Didn’t change a scheduled task',
    'Didn’t save a skill',
    'Didn’t delete a skill',
    'Didn’t change a skill',
    'Didn’t delete forever',
  ]);
});

test('a declined forget has no preview', () => {
  expect(
    toolRenderer('forget').preview?.({
      active: false,
      args: {},
      callId: 'bar',
      details: {
        approval: { action: 'foo', decision: 'denied', summary: [] },
      },
      history: [],
      output: '',
    })
  ).toBeUndefined();
});

function pinSteps(pinned: boolean) {
  const [active] = line('chat_pin', true, { pinned });

  return [
    active,
    line(
      'chat_pin',
      false,
      { pinned },
      { chat: { id: 1, pinned, title: null } }
    )[0],
    failedTitle(active ?? ''),
  ];
}

test('unpinning a chat says so at every step', () => {
  expect([pinSteps(true), pinSteps(false)]).toEqual([
    ['Pinning a chat', 'Pinned a chat', 'Couldn’t pin a chat'],
    ['Unpinning a chat', 'Unpinned a chat', 'Couldn’t unpin a chat'],
  ]);
});

test('a failed tool says what it couldn’t do', () => {
  expect([
    failedTitle('Running foo'),
    failedTitle('Searching the web for “foo”'),
    failedTitle('Looking through your chats'),
    failedTitle('Foo bar'),
  ]).toEqual([
    'Couldn’t run foo',
    'Couldn’t search the web for “foo”',
    'Couldn’t look through your chats',
    'Foo bar failed',
  ]);
});

test('every Lab tool that fails says what it couldn’t do', () => {
  const view = {
    active: false,
    args: {},
    callId: 'foo',
    details: undefined,
    history: [],
    output: '',
  };

  expect(
    toolNames.filter(
      (name) => !stepTitle(name, view, 'failed').startsWith('Couldn’t ')
    )
  ).toEqual([]);
});

function issue(path: (number | string)[], keyword = 'required') {
  return { keyword, message: 'foo', path };
}

test('validation issues read as plain language', () => {
  expect(
    issueLines([
      issue(['tasks', 0, 'title']),
      issue(['tasks', 1, 'title']),
      issue(['tasks', 2, 'title']),
      issue(['tasks', 4, 'title']),
      issue(['tasks', 4, 'title']),
      issue(['tasks', 5], 'type'),
      issue(['tasks', 6], 'type'),
      issue(['entries', 0, 'changes', 1, 'text'], 'unevaluatedProperties'),
      issue(['queries', 2], 'unevaluatedItems'),
      issue(['queries', 2], 'unevaluatedItems'),
      issue(['bar'], 'type'),
      issue([], 'type'),
    ])
  ).toEqual([
    'Tasks 1–3 and 5: title is missing',
    'Tasks 6 and 7 are invalid (foo)',
    'Entry 1, Change 2: text is not expected',
    'Query 3 is not expected',
    'bar is invalid (foo)',
    'The request is invalid (foo)',
  ]);
});

test('results stored by older versions can still be read', () => {
  const connector = {
    enabled: true,
    error: null,
    id: 1,
    name: 'foo',
    status: 'off',
    tools: 0,
    url: 'https://foo.example',
  };

  const project = { id: 1, name: 'foo' };

  const change = { personality: 'foo' };

  const results = [{ title: 'foo', url: 'https://foo.example' }];

  const subagents = [{ status: 'done', summary: 'foo', title: 'bar' }];

  expect([
    readDetails('connector_list', { connectors: [connector], count: 1 }),
    readDetails('delegate', { subagents }),
    readDetails('forget', { id: 'foo' }),
    readDetails('library_read', { id: 1 }),
    readDetails('library_search', { count: 1 }),
    readDetails('preferences_update', { change }),
    readDetails('project_create', { project }),
    readDetails('remember', { id: 'foo' }),
    readDetails('web_search', { results }),
  ]).toEqual([
    { connectors: [connector], count: 1 },
    { subagents },
    { id: 'foo' },
    { id: 1 },
    { count: 1 },
    { change },
    { project },
    { id: 'foo' },
    { results },
  ]);
});
