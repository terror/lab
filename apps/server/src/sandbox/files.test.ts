import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { afterEach, expect, test } from 'bun:test';

import { signIn } from '../../test/auth';
import { chat, toolOutputs } from '../../test/client';
import { memoryProvider } from '../../test/computer';
import { script, toolCall } from '../../test/models';
import { useSandboxProvider } from './active-provider';

afterEach(() => {
  useSandboxProvider(undefined);
});

test('files too large to read or save are refused without loading them whole', async () => {
  const headers = await signIn();

  const limits: number[] = [];

  useSandboxProvider({
    ...memoryProvider(),
    read: async (_computer, _path, limit) => {
      limits.push(limit);

      return new Uint8Array(limit);
    },
  });

  script(
    toolCall('sandbox_read', { path: 'foo' }),
    toolCall('sandbox_save', { path: 'foo' }),
    fauxAssistantMessage('bar')
  );

  const id = await chat(headers, { content: 'baz' });

  expect({ limits, outputs: await toolOutputs(headers, id) }).toEqual({
    limits: [5_000_001, 100_000_001],
    outputs: [
      'foo is over 5000000 bytes, too large to read. Look at parts of it with sandbox_exec, for example with head or grep.',
      'foo is over 100000000 bytes, too large to save to the library.',
    ],
  });
});
