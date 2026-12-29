import { expect, test } from 'vitest';

import { hasStaleRun, markActive } from './chats';
import type { ListedChat } from './conversations';

function chatId(id: number) {
  return id as ListedChat['id'];
}

test('chats take their marks from the active ones', () => {
  const idle = { id: chatId(1), running: false, unread: true, waiting: false };

  const asked = { id: chatId(2), running: true, unread: false, waiting: true };

  const chats = [idle, asked];

  const active = [{ id: chatId(1), title: 'foo', waiting: true }];

  expect({
    known: markActive(chats, active),
    stale: [
      active,
      [{ ...active[0], id: chatId(2), title: null, waiting: true }],
    ].map((listed) => hasStaleRun(chats, listed)),
    unknown: markActive(chats, undefined),
  }).toEqual({
    known: [
      { ...idle, running: true, unread: false, waiting: true },
      { ...asked, waiting: false },
    ],
    stale: [true, false],
    unknown: chats,
  });
});
