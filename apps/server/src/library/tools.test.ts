import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { expect, test } from 'bun:test';

import { signIn } from '../../test/auth';
import { call, chat, toolOutputs } from '../../test/client';
import { script, toolCall } from '../../test/models';

test('the agent searches and reads the library in pages', async () => {
  const headers = await signIn();

  await chat(headers, {
    attachments: [{ name: 'foo.txt', text: 'abcdefghij', type: 'file' }],
    content: 'bar',
  });

  const { body } = await call(headers, 'GET', '/library');

  const [item] = body.items;

  script(
    toolCall('library_search', { query: 'foo txt' }),
    toolCall('library_search', { query: '???' }),
    toolCall('library_read', { id: item.id, length: 3, offset: 2 }),
    fauxAssistantMessage('baz')
  );

  const id = await chat(headers, { content: 'baz' });

  script(
    toolCall('library_read', { id: item.id }),
    fauxAssistantMessage('baz')
  );

  const stranger = await signIn();

  const other = await chat(stranger, { content: 'baz' });

  expect([
    await toolOutputs(headers, id),
    await toolOutputs(stranger, other),
  ]).toEqual([
    [
      `[${item.id}] foo.txt (file, 10 bytes, ${item.createdAt.slice(0, 10)}, from "foo")`,
      'No matching files.',
      'foo.txt\n\ncde\n\n[Showing characters 2–5 of 10. Call library_read with offset 5 to continue.]',
    ],
    [`No library item has the id ${item.id}.`],
  ]);
});

test('the agent sees pictures in the library', async () => {
  const headers = await signIn();

  await chat(headers, {
    attachments: [
      { data: 'Zm9v', mimeType: 'image/png', name: 'foo.png', type: 'image' },
    ],
    content: 'bar',
  });

  const [item] = (await call(headers, 'GET', '/library')).body.items;

  const seen: unknown[] = [];

  script(toolCall('library_read', { id: item.id }), ({ messages }) => {
    seen.push(messages.at(-1)?.content);

    return fauxAssistantMessage('baz');
  });

  await chat(headers, { content: 'baz' });

  expect(seen).toEqual([
    [
      { text: 'foo.png', type: 'text' },
      { data: 'Zm9v', mimeType: 'image/png', type: 'image' },
    ],
  ]);
});

test('a library search says when it leaves files out', async () => {
  const headers = await signIn();

  for (const _ of [1, 2, 3]) {
    await chat(headers, {
      attachments: Array.from({ length: 7 }, () => ({
        name: 'foo',
        text: 'bar',
        type: 'file',
      })),
      content: 'baz',
    });
  }

  script(toolCall('library_search', {}), fauxAssistantMessage('qux'));

  const [output] = await toolOutputs(
    headers,
    await chat(headers, { content: 'baz' })
  );

  const lines = output?.split('\n') ?? [];

  expect([lines.length, lines.at(-1)]).toEqual([
    22,
    '[Only the newest 20 are listed. Use a more specific query to find older ones.]',
  ]);
});
