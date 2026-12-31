import type { TranscriptItem } from '@earendil-works/pi-durable';
import { CONTINUE_PROMPT } from '@lab/protocol/schemas';
import { expect, test } from 'vitest';

import { cachedRows } from './rows';

test('an image from an earlier version loads through the open chat', () => {
  const item = {
    entry: {
      conversationId: 1,
      data: { text: 'foo' },
      id: 3,
      kind: 'lab.message',
      model: [
        {
          content: [{ data: '', mimeType: 'image/png', type: 'image' }],
          role: 'user',
          timestamp: 4,
        },
      ],
    },
    kind: 'entry',
  } as unknown as TranscriptItem;

  expect(cachedRows(2, item)).toEqual([
    {
      bubble: {
        files: [],
        id: 'entry-3',
        images: [
          `${window.location.origin}/api/conversations/2/entries/3/images/0`,
        ],
        names: [],
        sender: { kind: 'owner' },
        text: 'foo',
      },
      entryId: 3,
      key: 'entry-3',
      kind: 'user',
      sent: 4,
    },
  ]);
});

test('asking the model to carry on does not show as a message', () => {
  const item = {
    entry: {
      conversationId: 1,
      id: 3,
      kind: 'pi.user',
      model: [{ content: CONTINUE_PROMPT, role: 'user', timestamp: 4 }],
    },
    kind: 'entry',
  } as unknown as TranscriptItem;

  expect(cachedRows(2, item)).toEqual([]);
});
