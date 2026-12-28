import { expect, test } from 'bun:test';

import { hasStaleRun, markActive } from './chats';

test('chats take their marks from the active ones', () => {
  const idle = { id: 1, running: false, unread: true, waiting: false };

  const asked = { id: 2, running: true, unread: false, waiting: true };

  const chats = [idle, asked];

  const active = [{ id: 1, title: 'foo', waiting: true }];

  expect({
    known: markActive(chats, active),
    stale: [active, [{ ...active[0], id: 2, title: null, waiting: true }]].map(
      (listed) => hasStaleRun(chats, listed)
    ),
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
