import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { DeadlineSandbox, workerSlots } from '@lab/harness';
import { toolNames } from '@lab/protocol/details';
import { expect, test } from 'bun:test';

import { signIn } from '../test/auth';
import { call, chat, ran, toolDetails } from '../test/client';
import { prompts, script, toolCall } from '../test/models';
import { sharedExtensions } from './chats/sharing';
import { extensions, grants } from './extensions';

test('the agent can run code that calls other tools', async () => {
  const headers = await signIn();

  expect(
    await ran(
      headers,
      'const found = await tools.library_search({ query: "foo" }); return [1 + 2, found];'
    )
  ).toEqual([
    expect.stringMatching(
      /^Script completed\nWall time \d+\.\d seconds\nOutput:\n\[3,"No matching files\."\]$/
    ),
  ]);
});

test('the prompt names the tools scripts can call', async () => {
  const headers = await signIn();

  prompts.length = 0;

  const [output] = await ran(
    headers,
    "return ALL_TOOLS.map(({ name }) => name).join(', ');"
  );

  const names = output?.split('Output:\n')[1];

  expect(prompts[0]?.codemode).toBe(
    `<codemode>\nScripts can call these tools as \`await tools.<name>({ ...args })\`, with the arguments you would give them yourself: ${names}. Each resolves to its output as a string. Find any tool that is not listed here with \`api({ query: "what you want to do" })\`. Some tools wait for the user's approval, for as long as that takes. Read everything the script needs first, then make those calls together with \`Promise.all\`, so the user answers them all at once. A declined call resolves to "The user declined to run it.": carry on with the rest, tell the user what was left out, and never run a script again to get past it.\n</codemode>`
  );
});

test('scripts cannot make apps or save files, which only a chat records', async () => {
  const headers = await signIn();

  expect(
    await ran(
      headers,
      "return ['artifact_create', 'artifact_update', 'library_search', 'sandbox_save'].filter((name) => name in tools);"
    )
  ).toEqual([
    expect.stringMatching(
      /^Script completed\nWall time \d+\.\d seconds\nOutput:\n\["library_search"\]$/
    ),
  ]);
});

test('scripts cannot grow past the memory cap', async () => {
  const headers = await signIn();

  expect(
    await ran(headers, 'return "a".repeat(200 * 1024 * 1024).length;')
  ).toEqual([
    expect.stringMatching(
      /^Script failed\nWall time \d+\.\d seconds\nOutput:\nScript error:\nInternalError: out of memory\n {4}at <anonymous> \(codemode\.js:1:\d+\)\n\nNo tool calls were made\.$/
    ),
  ]);
});

test('scripts stop at the default deadline, and never after the longest one', async () => {
  const sandbox = new DeadlineSandbox({ maxTimeoutMs: 200, timeoutMs: 100 });

  async function timeout(requested: number | undefined, actual: number) {
    const { result } = sandbox.start('while (true) {}', {
      onCall: () => undefined,
      seed: 0,
      startedAt: 0,
      timeoutMs: requested,
    });

    expect(await result).toEqual({
      calls: [],
      error: {
        kind: 'timeout',
        message: `Execution timed out after ${actual} ms`,
      },
      ok: false,
      output: [],
    });
  }

  await timeout(undefined, 100);
  await timeout(150, 150);
  await timeout(60_000, 200);

  await sandbox.close();
});

test('scripts past the limit are refused until a running one exits', async () => {
  const exits = new Array<Promise<void>>();

  const sandbox = new DeadlineSandbox({
    acquireWorker: workerSlots(1),
    maxTimeoutMs: 200,
    onWorkerStarted: (exited) => {
      exits.push(exited);
    },
    timeoutMs: 200,
  });

  const start = (code: string) =>
    sandbox.start(code, { onCall: () => undefined, seed: 0, startedAt: 0 })
      .result;

  const running = start('while (true) {}');

  expect(await start('return "foo";')).toEqual({
    calls: [],
    error: {
      kind: 'sandbox',
      message: 'Too many scripts are running. Try again once one ends.',
    },
    ok: false,
    output: [],
  });

  await running;

  await Promise.all(exits);

  expect(await start('return "bar";')).toEqual({
    calls: [],
    during: { issued: 0, seq: 0 },
    ok: true,
    output: [],
    storeWrites: { delete: [], set: {} },
    value: 'bar',
  });

  await sandbox.close();
});

test('the web app has a preview for every tool the model can call', () => {
  const callable = extensions
    .flatMap((extension) => extension.tools ?? [])
    .filter(({ callers }) => callers === undefined || callers.includes('model'))
    .map(({ name }) => name)
    .toSorted();

  expect(callable).toEqual([...toolNames].toSorted());
});

test('shared chats and subagents go without only these extensions', () => {
  const installed = new Set(extensions.map(({ name }) => name).toSorted());

  const shared = new Set<string>(sharedExtensions);

  const granted = new Set(grants.map(({ extension }) => extension.name));

  expect({
    shared: [...installed.difference(shared)],
    subagents: [...installed.difference(granted)],
  }).toEqual({
    shared: [
      'lab.apps',
      'lab.chats',
      'lab.connectors',
      'lab.history',
      'lab.library',
      'lab.location',
      'lab.memory',
      'lab.preferences',
      'lab.project',
      'lab.sandbox',
      'lab.schedule',
      'lab.skills',
      'lab.trash',
    ],
    subagents: [
      'codemode',
      'lab.apps',
      'lab.artifact-apps',
      'lab.artifacts',
      'lab.ask',
      'lab.cards',
      'lab.chats',
      'lab.connectors',
      'lab.delegate',
      'lab.images',
      'lab.location',
      'lab.memory',
      'lab.places',
      'lab.plan',
      'lab.preferences',
      'lab.project',
      'lab.schedule',
      'lab.skills',
      'lab.title',
      'lab.trash',
    ],
  });
});

test('tools trim the text they save and reject blank text', async () => {
  const headers = await signIn();

  const { project } = (
    await call(headers, 'POST', '/projects', { name: 'foo' })
  ).body;

  const [memory] = (await call(headers, 'POST', '/memory', { text: 'foo' }))
    .body.memories;

  const saves = (value: string) => [
    toolCall('chat_rename', { title: value }),
    toolCall('plan_update', { steps: [{ status: 'done', text: value }] }),
    toolCall('project_create', { name: value }),
    toolCall('project_update', { id: project.id, name: value }),
    toolCall('memory_update', { id: memory.id, text: value }),
    toolCall('remember', { text: value }),
  ];

  const skill = { description: 'foo', instructions: 'foo', name: ' ' };

  script(
    ...saves(' '),
    toolCall('skill_create', skill),
    toolCall('skill_update', { id: 'foo', ...skill }),
    fauxAssistantMessage('foo')
  );

  const blank = await chat(headers, { content: 'foo' });

  script(...saves(' bar '), fauxAssistantMessage('foo'));

  const padded = await chat(headers, { content: 'foo' });

  const [, { id }] = (await call(headers, 'GET', '/memory')).body.memories;

  const created = (await call(headers, 'GET', '/projects')).body.projects.find(
    ({ id: other }: { id: number }) => other !== project.id
  );

  expect({
    blank: await toolDetails(headers, blank),
    padded: await toolDetails(headers, padded),
  }).toEqual({
    blank: Array.from({ length: 8 }, () => ({
      error: expect.objectContaining({ kind: 'invalid' }),
    })),
    padded: [
      { chat: { id: padded, pinned: false, title: 'bar' } },
      { steps: [{ status: 'done', text: 'bar' }] },
      { project: { id: created.id, instructions: '', name: 'bar' } },
      { project: { id: project.id, instructions: '', name: 'bar' } },
      { id: memory.id, text: 'bar' },
      { id, text: 'bar' },
    ],
  });
});

test('failed tool calls carry a structured error', async () => {
  const headers = await signIn();

  script(
    toolCall('foo', {}),
    toolCall('delegate', { tasks: [{ prompt: 'bar' }, { title: 'baz' }] }),
    toolCall('forget', { id: 'bar' }),
    fauxAssistantMessage('qux')
  );

  const id = await chat(headers, { content: 'foo' });

  expect(await toolDetails(headers, id)).toEqual([
    {
      error: {
        issues: [],
        kind: 'unavailable',
        message: 'Tool foo is not available',
      },
    },
    {
      error: {
        issues: [
          {
            keyword: 'required',
            message: 'missing',
            path: ['tasks', 0, 'title'],
          },
          {
            keyword: 'required',
            message: 'missing',
            path: ['tasks', 1, 'prompt'],
          },
        ],
        kind: 'invalid',
        message:
          'Validation failed for tool "delegate":\n  - tasks.0.title: missing\n  - tasks.1.prompt: missing\n\nReceived arguments:\n{\n  "tasks": [\n    {\n      "prompt": "bar"\n    },\n    {\n      "title": "baz"\n    }\n  ]\n}',
      },
    },
    {
      error: {
        issues: [],
        kind: 'failed',
        message: 'No memory has the id bar.',
      },
    },
  ]);
});
