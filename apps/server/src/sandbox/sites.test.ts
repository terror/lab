import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { afterEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import {
  answer,
  answered,
  call,
  chat,
  restart,
  settle,
  stopsQuickly,
  toolDetails,
  toolOutputs,
} from '../../test/client';
import { memoryProvider } from '../../test/computer';
import { script, toolCall } from '../../test/models';
import { db } from '../core/db';
import { runTask } from '../schedules/scheduler';
import { useSandboxProvider } from './active-provider';
import type { SandboxProvider } from './provider';

afterEach(() => {
  useSandboxProvider(undefined);
});

function recorder() {
  const runs: unknown[] = [];

  const provider: SandboxProvider = {
    ...memoryProvider(),
    run: async (_computer, { command, sites }) => {
      runs.push([command, sites]);

      return { exitCode: 0 };
    },
  };

  return { provider, runs };
}

const refusal = (site: string) => [
  `Not run, because ${site} isn't a site's name. Give names such as api.example.com, without https:// or a path.`,
];

const reach = (command: string, sites: string[]) =>
  toolCall('sandbox_exec', { command, sites }, command);

test('a command reaches other sites only once you approve it', async () => {
  const headers = await signIn();

  const { provider, runs } = recorder();

  useSandboxProvider(provider);

  script(
    reach('foo', ['Foo.com', 'bar.com']),
    reach('bar', ['foo.com']),
    fauxAssistantMessage('baz')
  );

  const id = await answered(headers, [
    ['foo', 'approved'],
    ['bar', 'denied'],
  ]);

  expect({
    details: await toolDetails(headers, id),
    outputs: await toolOutputs(headers, id),
    runs,
  }).toEqual({
    details: [
      {
        approval: {
          action: 'Run a command that can reach foo.com and bar.com',
          decision: 'approved',
          summary: ['foo'],
        },
        computer: 'cloud',
        durationMs: expect.any(Number),
        exitCode: 0,
      },
      {
        approval: {
          action: 'Run a command that can reach foo.com',
          decision: 'denied',
          summary: ['bar'],
        },
      },
    ],
    outputs: ['Exit code 0', 'The user declined to run this command.'],
    runs: [['foo', ['foo.com', 'bar.com']]],
  });
});

test('sites are not asked for when they are wrong, or your internet setting decides', async () => {
  const headers = await signIn();

  const { provider, runs } = recorder();

  useSandboxProvider(provider);

  const attempt = async (sites: string[]) => {
    script(reach('foo', sites), fauxAssistantMessage('bar'));

    return toolOutputs(headers, await chat(headers, { content: 'foo' }));
  };

  const wrong = [
    await attempt(['https://foo.com']),
    await attempt(['*.foo.com']),
    await attempt(['127.0.0.1']),
  ];

  await call(headers, 'PATCH', '/computer', { network: 'none' });

  const off = await attempt(['foo.com']);

  await call(headers, 'PATCH', '/computer', { network: 'any' });

  const on = await attempt(['foo.com']);

  expect({ off, on, runs, wrong }).toEqual({
    off: [
      'Not run, because the user turned off internet access for this computer in Settings, under Computer.',
    ],
    on: ['Exit code 0'],
    runs: [['foo', []]],
    wrong: [
      refusal('https://foo.com'),
      refusal('*.foo.com'),
      refusal('127.0.0.1'),
    ],
  });
});

test('a scheduled run asks for no sites, because nobody is there to approve them', async () => {
  const headers = await signIn();

  const { provider, runs } = recorder();

  useSandboxProvider(provider);

  script(
    toolCall(
      'schedule_create',
      {
        cron: '0 9 * * *',
        description: 'Every day at 9am',
        prompt: 'bar',
        timezone: 'UTC',
        title: 'foo',
      },
      'foo'
    ),
    fauxAssistantMessage('foo')
  );

  const id = await answered(headers, [['foo', 'approved']]);

  const tasks = await db
    .select()
    .from(schema.scheduledTask)
    .where(eq(schema.scheduledTask.conversationId, id));

  script(
    reach('bar', []),
    reach('baz', ['foo.com']),
    fauxAssistantMessage('foo')
  );

  await Promise.all(tasks.map((task) => runTask(task)));
  await settle(id);

  expect({ output: (await toolOutputs(headers, id)).at(-1), runs }).toEqual({
    output:
      'Not run, because nobody can approve these sites here. Work without them, or tell the user this needs full internet access in Settings, under Computer.',
    runs: [['bar', []]],
  });
});

test('a command stopped while it runs still shows what you approved', async () => {
  const headers = await signIn();

  const running = Promise.withResolvers<void>();

  useSandboxProvider({
    ...memoryProvider(),
    run: async () => {
      running.resolve();

      return new Promise(() => {});
    },
  });

  script(reach('foo', ['foo.com']));

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  await answer(headers, body.id, 'foo', 'approved');

  await running.promise;

  await stopsQuickly(headers, body.id);

  await settle(body.id);

  expect(await toolDetails(headers, body.id)).toEqual([
    {
      approval: {
        action: 'Run a command that can reach foo.com',
        decision: 'approved',
        summary: ['foo'],
      },
      computer: 'cloud',
      error: {
        issues: [],
        kind: 'aborted',
        message: 'Tool sandbox_exec was aborted',
      },
    },
  ]);
});

test('an approved command keeps its sites when Lab restarts after the internet is turned off', async () => {
  const headers = await signIn();

  const started = Promise.withResolvers<void>();

  const resumed: unknown[] = [];

  useSandboxProvider({
    ...memoryProvider(),
    run: async (_computer, { onStart, running, signal, sites }) => {
      if (running) {
        resumed.push(running.id, sites);

        return { exitCode: 0 };
      }

      await onStart?.({ group: 'foo', id: 'bar', startedAt: 0 });

      return new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(signal.reason));
        started.resolve();
      });
    },
  });

  script(reach('foo', ['foo.com']), fauxAssistantMessage('baz'));

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  await answer(headers, body.id, 'foo', 'approved');

  await started.promise;

  await call(headers, 'PATCH', '/computer', { network: 'none' });

  await restart();

  await settle(body.id);

  expect({
    details: await toolDetails(headers, body.id),
    outputs: await toolOutputs(headers, body.id),
    resumed,
  }).toEqual({
    details: [
      {
        approval: {
          action: 'Run a command that can reach foo.com',
          decision: 'approved',
          summary: ['foo'],
        },
        computer: 'cloud',
        durationMs: expect.any(Number),
        exitCode: 0,
      },
    ],
    outputs: ['Exit code 0'],
    resumed: ['bar', ['foo.com']],
  });
});
