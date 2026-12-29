import { afterEach, expect, test } from 'bun:test';

import { signIn } from '../../test/auth';
import {
  call,
  chat,
  settle,
  stopsQuickly,
  toolDetails,
  toolOutputs,
} from '../../test/client';
import { memoryProvider, png, shownImages } from '../../test/computer';
import { script, toolCall } from '../../test/models';
import { useSandboxProvider } from './active-provider';

afterEach(() => {
  useSandboxProvider(undefined);
});

test('stopping a chat does not wait for a computer that is stuck', async () => {
  const headers = await signIn();

  const stuck = Promise.withResolvers<undefined>();

  const waiting = [0, 1, 2].map(() => Promise.withResolvers<void>());

  useSandboxProvider({
    ...memoryProvider(),
    read: () => {
      waiting.shift()?.resolve();

      return stuck.promise;
    },
  });

  const read = toolCall('sandbox_read', { path: 'foo' });

  const stops = async (
    tool: string,
    ...steps: ReturnType<typeof toolCall>[]
  ) => {
    const [next] = waiting;

    script(...steps);

    const { body } = await call(headers, 'POST', '/conversations', {
      content: 'foo',
    });

    await next?.promise;

    await stopsQuickly(headers, body.id);

    expect(await toolOutputs(headers, body.id)).toEqual([
      `<harness>\n[error] Tool ${tool} was aborted\n</harness>`,
    ]);
  };

  await stops('sandbox_read', read);

  await stops(
    'codemode',
    toolCall('codemode', {
      code: 'return await tools.sandbox_read({ path: "foo" });',
    })
  );

  await stops(
    'delegate',
    toolCall('delegate', { tasks: [{ prompt: 'foo', title: 'bar' }] }),
    read
  );

  stuck.reject(new Error('bar'));

  await settle();
});

test('pictures on the computer are shown to the agent', async () => {
  const headers = await signIn();

  const huge = Buffer.from(png);

  huge.writeUInt32BE(10_000, 16);
  huge.writeUInt32BE(10_000, 20);

  const contents = [png, huge, png.subarray(0, 40)];

  useSandboxProvider({
    ...memoryProvider(),
    read: async () => contents.shift(),
  });

  const seen: string[] = [];

  script(
    toolCall('sandbox_read', { path: 'foo' }),
    toolCall('sandbox_read', { path: 'foo' }),
    toolCall('sandbox_read', { path: 'foo' }),
    shownImages(seen)
  );

  const id = await chat(headers, { content: 'bar' });

  expect({
    details: await toolDetails(headers, id),
    outputs: await toolOutputs(headers, id),
    seen,
  }).toEqual({
    details: [
      { computer: 'cloud', path: 'foo', size: png.byteLength },
      { computer: 'cloud', path: 'foo', size: png.byteLength },
      { computer: 'cloud', path: 'foo', size: 40 },
    ],
    outputs: [
      `foo (image/png, ${png.byteLength} bytes)`,
      'foo is a picture too large to look at. Make a smaller copy with sandbox_exec and read that.',
      'foo is a binary file of 40 bytes. Save it to the library with sandbox_save to share it. It could not be shown because the picture is damaged.',
    ],
    seen: [`image/png ${png.toString('base64')}`],
  });
});
