import { expect, test } from 'vitest';

import { queuedMessages } from './bubbles';

test('queued messages show what was typed and attached, not the prompt', () => {
  expect(
    queuedMessages({
      items: [
        {
          content: [
            {
              text: 'foo\n\n<file name="bar.txt">\nbaz\n</file>',
              type: 'text',
            },
            { data: 'cXV4', mimeType: 'image/png', type: 'image' },
          ],
          entry: {
            data: {
              files: [
                { name: 'bar.txt', text: 'baz', type: 'file' },
                { name: 'qux.png', type: 'image' },
              ],
              pointers: [{ id: 1, kind: 'chat', name: 'bob', type: 'pointer' }],
              text: 'foo',
            },
            kind: 'lab.message',
          },
          id: 7,
          mode: 'followUp',
        },
      ],
    } as unknown as Parameters<typeof queuedMessages>[0])
  ).toEqual([
    {
      bubble: {
        files: [{ name: 'bar.txt' }],
        id: 'queued-7',
        images: ['data:image/png;base64,cXV4'],
        names: ['bar.txt', 'qux.png', 'bob'],
        sender: { kind: 'owner' },
        text: 'foo',
      },
      mode: 'followUp',
      submission: 7,
    },
  ]);
});
