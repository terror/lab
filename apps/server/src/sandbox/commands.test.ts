import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  fauxAssistantMessage,
  fauxText,
  fauxToolCall,
} from '@earendil-works/pi-ai';
import { afterEach, expect, test } from 'bun:test';

import { signIn } from '../../test/auth';
import {
  call,
  chat,
  settle,
  toolDetails,
  toolOutputs,
} from '../../test/client';
import { memoryProvider } from '../../test/computer';
import { script, toolCall } from '../../test/models';
import { harness } from '../core/harness';
import { startPipelines } from '../pipelines';
import { openLabHarness } from '../runtime';
import { useSandboxProvider } from './active-provider';
import { setChatPlace } from './place';
import type { SandboxProvider } from './provider';

afterEach(() => {
  useSandboxProvider(undefined);
});

test('a command carries on in the cloud after its chat moves', async () => {
  const headers = await signIn();

  const started = Promise.withResolvers<void>();

  useSandboxProvider({
    ...memoryProvider(),
    run: async (_computer, { onOutput, onStart, running, signal }) => {
      if (running) {
        onOutput(running.id);

        return { exitCode: 0 };
      }

      await onStart?.({ group: 'foo', id: 'bar', startedAt: 0 });

      return new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(signal.reason));
        started.resolve();
      });
    },
  });

  script(
    toolCall('sandbox_exec', { command: 'baz' }),
    fauxAssistantMessage('qux')
  );

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  await started.promise;

  await harness().close(BACKGROUND_CONTEXT);
  await setChatPlace(body.id, 'mac');
  await openLabHarness();

  startPipelines();
  harness().resume();

  await settle(body.id);

  expect(await toolOutputs(headers, body.id)).toEqual(['Exit code 0\n\nbar']);
});

test('commands run on the user computer in the chat directory', async () => {
  const headers = await signIn();

  const runs: [string, string, string][] = [];

  const provider: SandboxProvider = {
    ...memoryProvider(),
    run: async ({ name }, { command, cwd, onOutput }) => {
      runs.push([name.slice(0, 4), cwd.split('/')[0] ?? '', command]);

      onOutput('foo\n');
      onOutput('bar\n');

      return { exitCode: command === 'false' ? 1 : 0 };
    },
  };

  script(
    toolCall('sandbox_exec', { command: 'echo foo' }),
    fauxAssistantMessage('baz')
  );

  const missing = await chat(headers, { content: 'foo' });

  useSandboxProvider(provider);

  script(
    toolCall('sandbox_exec', { command: 'echo foo' }),
    toolCall('sandbox_exec', { command: 'false' }),
    fauxAssistantMessage('baz')
  );

  const id = await chat(headers, { content: 'foo' });

  const details = (await toolDetails(headers, id)).map(
    (detail) => (detail as { exitCode: number }).exitCode
  );

  expect({
    details,
    missing: await toolOutputs(headers, missing),
    outputs: await toolOutputs(headers, id),
    runs,
  }).toEqual({
    details: [0, 1],
    missing: ["The user's computer isn't set up."],
    outputs: ['Exit code 0\n\nfoo\nbar\n', 'Exit code 1\n\nfoo\nbar\n'],
    runs: [
      ['lab-', 'chats', 'echo foo'],
      ['lab-', 'chats', 'false'],
    ],
  });
});

test('a command killed at its timeout says so', async () => {
  const headers = await signIn();

  useSandboxProvider({
    ...memoryProvider(),
    run: async (_computer, { command, onOutput, timeoutMs }) => {
      if (command === 'foo') {
        await Bun.sleep(timeoutMs);
      }

      onOutput('bar');

      return { exitCode: 124 };
    },
  });

  script(
    toolCall('sandbox_exec', { command: 'foo', timeout: 1 }),
    toolCall('sandbox_exec', { command: 'baz', timeout: 1 }),
    fauxAssistantMessage('qux')
  );

  const id = await chat(headers, { content: 'foo' });

  expect(await toolOutputs(headers, id)).toEqual([
    'Exit code 124, killed after its 1 second timeout\n\nbar',
    'Exit code 124\n\nbar',
  ]);
});

test('long tool output is shown in pages the agent can keep reading', async () => {
  const headers = await signIn();

  const output = 'a\n'.repeat(70_000);

  useSandboxProvider({
    ...memoryProvider(),
    run: async (_computer, { onOutput }) => {
      onOutput(output);

      return { exitCode: 0 };
    },
  });

  script(
    toolCall('sandbox_exec', { command: 'foo' }, 'bar'),
    toolCall('tool_output_read', { call_id: 'bar', offset: 100_000 }),
    fauxAssistantMessage('baz')
  );

  const id = await chat(headers, { content: 'qux' });

  const text = `Exit code 0\n\n${output}`;

  expect(await toolOutputs(headers, id)).toEqual([
    `${text.slice(0, 100_000)}\n\n[Showing characters 0–100000 of ${text.length}. Call tool_output_read with call_id "bar" and offset 100000 to read more.]`,
    `${text.slice(100_000)}\n\n[End of output at character ${text.length}.]`,
  ]);
});

test('long output from many tools at once shares the room a model has', async () => {
  const headers = await signIn();

  const output = 'a'.repeat(70_000);

  useSandboxProvider({
    ...memoryProvider(),
    run: async (_computer, { onOutput }) => {
      onOutput(output);

      return { exitCode: 0 };
    },
  });

  script(
    fauxAssistantMessage(
      ['bar', 'baz', 'bob', 'qux'].map((id) =>
        fauxToolCall('sandbox_exec', { command: 'foo' }, { id })
      ),
      { stopReason: 'toolUse' }
    ),
    toolCall('tool_output_read', { call_id: 'qux', offset: 53_333 }),
    fauxAssistantMessage('foo')
  );

  const id = await chat(headers, { content: 'foo' });

  const text = `Exit code 0\n\n${output}`;

  expect((await toolOutputs(headers, id)).toSorted()).toEqual([
    ...['bar', 'baz', 'bob', 'qux'].map(
      (callId) =>
        `${text.slice(0, 53_333)}\n\n[Showing characters 0–53333 of ${text.length}. Call tool_output_read with call_id "${callId}" and offset 53333 to read more.]`
    ),
    `${text.slice(53_333)}\n\n[End of output at character ${text.length}.]`,
  ]);
});

test('long output leaves room for the answer in a chat that is nearly full', async () => {
  const headers = await signIn();

  useSandboxProvider({
    ...memoryProvider(),
    run: async (_computer, { onOutput }) => {
      onOutput('a'.repeat(3_000));

      return { exitCode: 0 };
    },
  });

  script(
    fauxAssistantMessage(
      [
        fauxText('b'.repeat(480_000)),
        fauxToolCall('sandbox_exec', { command: 'foo' }, { id: 'bar' }),
      ],
      { stopReason: 'toolUse' }
    ),
    fauxAssistantMessage('baz')
  );

  const id = await chat(headers, { content: 'qux' });

  const text = `Exit code 0\n\n${'a'.repeat(3_000)}`;

  expect(await toolOutputs(headers, id)).toEqual([
    `${text.slice(0, 1_666)}\n\n[Showing characters 0–1666 of ${text.length}. Call tool_output_read with call_id "bar" and offset 1666 to read more.]`,
  ]);
});

test('command output past four million characters is cut', async () => {
  const headers = await signIn();

  useSandboxProvider({
    ...memoryProvider(),
    run: async (_computer, { onOutput }) => {
      for (let chunk = 0; chunk < 5; chunk += 1) {
        onOutput('a'.repeat(1_000_000));
      }

      return { exitCode: 0 };
    },
  });

  script(
    toolCall('sandbox_exec', { command: 'foo' }, 'bar'),
    fauxAssistantMessage('baz')
  );

  const id = await chat(headers, { content: 'qux' });

  const text = `Exit code 0\n\n${'a'.repeat(4_000_000)}\n\n[Output cut at 4000000 characters.]`;

  expect(await toolOutputs(headers, id)).toEqual([
    `${text.slice(0, 100_000)}\n\n[Showing characters 0–100000 of ${text.length}. Call tool_output_read with call_id "bar" and offset 100000 to read more.]`,
  ]);
});

test('the oldest long output is forgotten once a chat stores ten million characters', async () => {
  const headers = await signIn();

  useSandboxProvider({
    ...memoryProvider(),
    run: async (_computer, { onOutput }) => {
      onOutput('a'.repeat(4_000_000));

      return { exitCode: 0 };
    },
  });

  script(
    ...['foo', 'bar', 'baz'].map((id) =>
      toolCall('sandbox_exec', { command: 'foo' }, id)
    ),
    ...['foo', 'bar'].map((id) =>
      toolCall('tool_output_read', { call_id: id, offset: 4_000_010 })
    ),
    fauxAssistantMessage('qux')
  );

  const id = await chat(headers, { content: 'foo' });

  expect((await toolOutputs(headers, id)).slice(3)).toEqual([
    'No stored output has that call id.',
    'aaa\n\n[End of output at character 4000013.]',
  ]);
});
