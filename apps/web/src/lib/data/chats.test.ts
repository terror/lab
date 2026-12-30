import { expect, test } from 'vitest';

import { hasStaleRun, markActive } from './chats';
import type { ListedChat } from './conversations';

function chatId(id: number) {
  return id as ListedChat['id'];
}

test('chats take their marks from the active ones', () => {
  const unread = { activity: 'unread' as const, id: chatId(1) };

  const asked = { activity: 'waiting' as const, id: chatId(2) };

  const chats = [unread, asked];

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
      { ...unread, activity: 'waiting' },
      { ...asked, activity: 'running' },
    ],
    stale: [true, false],
    unknown: chats,
  });
});
