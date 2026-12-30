import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { afterEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import { call, chat, stopsQuickly, toolOutputs } from '../../test/client';
import { memoryProvider } from '../../test/computer';
import { script, toolCall } from '../../test/models';
import { person } from '../../test/people';
import { db } from '../core/db';
import { useSandboxProvider } from './active-provider';

afterEach(() => {
  useSandboxProvider(undefined);
});

test('files move between the computer and the library', async () => {
  const headers = await signIn();

  useSandboxProvider(memoryProvider());

  script(
    toolCall('sandbox_write', { content: 'foo', path: 'bar.txt' }),
    toolCall('sandbox_read', { path: 'bar.txt' }),
    toolCall('sandbox_list', {}),
    toolCall('sandbox_save', { path: 'bar.txt' }),
    fauxAssistantMessage('baz')
  );

  const id = await chat(headers, { content: 'foo' });

  const { body } = await call(headers, 'GET', '/library');

  const [saved] = body.items as { id: number; name: string; preview: string }[];

  script(
    toolCall('sandbox_upload', { libraryId: saved?.id ?? 0, path: 'qux.txt' }),
    toolCall('sandbox_read', { path: 'qux.txt' }),
    fauxAssistantMessage('baz')
  );

  const copied = await chat(headers, { content: 'foo' });

  expect({
    copied: await toolOutputs(headers, copied),
    library: saved && [saved.name, saved.preview],
    outputs: await toolOutputs(headers, id),
  }).toEqual({
    copied: [
      `Copied library file ${saved?.id} to qux.txt.`,
      'foo\n\n[End of file at character 3.]',
    ],
    library: ['bar.txt', 'foo'],
    outputs: [
      'Wrote 3 bytes to bar.txt.',
      'foo\n\n[End of file at character 3.]',
      'bar.txt (3 bytes)',
      'Saved bar.txt (3 bytes) to the library.',
    ],
  });
});

test('a document kept only as text is copied as a text file', async () => {
  const headers = await signIn();

  useSandboxProvider(memoryProvider());

  script(fauxAssistantMessage('bar'));

  await chat(headers, {
    attachments: [{ name: 'foo.pdf', text: 'bar', type: 'file' }],
    content: 'baz',
  });

  const { body } = await call(headers, 'GET', '/library');

  const { id: libraryId } = body.items[0];

  script(
    toolCall('sandbox_upload', { libraryId }),
    fauxAssistantMessage('bar')
  );

  const id = await chat(headers, { content: 'baz' });

  expect(await toolOutputs(headers, id)).toEqual([
    `Copied library file ${libraryId} to foo.pdf.txt.`,
  ]);
});

test('a picture saved with another name stays a picture', async () => {
  const headers = await signIn();

  useSandboxProvider({
    ...memoryProvider(),
    read: async () => new Uint8Array([0, 1, 2]),
  });

  script(
    toolCall('sandbox_save', { name: 'bar', path: 'foo.png' }),
    fauxAssistantMessage('baz')
  );

  await chat(headers, { content: 'baz' });

  const { body } = await call(headers, 'GET', '/library');

  expect([body.items[0].name, body.items[0].mimeType]).toEqual([
    'bar',
    'image/png',
  ]);
});

test('a binary file saved to the library is named as one when read', async () => {
  const headers = await signIn();

  useSandboxProvider({
    ...memoryProvider(),
    read: async () => new Uint8Array([0, 1, 2]),
  });

  script(
    toolCall('sandbox_save', { path: 'foo.zip' }),
    fauxAssistantMessage('bar')
  );

  await chat(headers, { content: 'bar' });

  const { body } = await call(headers, 'GET', '/library');

  script(
    toolCall('library_read', { id: body.items[0].id }),
    fauxAssistantMessage('bar')
  );

  const id = await chat(headers, { content: 'bar' });

  expect(await toolOutputs(headers, id)).toEqual([
    'foo.zip is a binary file of 3 bytes. Copy it to the computer with sandbox_upload to look inside.',
  ]);
});

test('a save stopped while its file is read keeps nothing', async () => {
  const { headers, id: ownerId } = await person();

  const reading = Promise.withResolvers<void>();

  const read = Promise.withResolvers<Uint8Array>();

  useSandboxProvider({
    ...memoryProvider(),
    read: () => {
      reading.resolve();

      return read.promise;
    },
  });

  script(toolCall('sandbox_save', { path: 'foo' }));

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  await reading.promise;

  await stopsQuickly(headers, body.id);

  read.resolve(new Uint8Array([0, 1, 2]));

  await Bun.sleep(100);

  expect(
    await db
      .select({ mimeType: schema.upload.mimeType })
      .from(schema.upload)
      .where(eq(schema.upload.ownerId, ownerId))
  ).toEqual([]);
});
