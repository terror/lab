import { browser } from 'wxt/browser';
import { z } from 'zod';

import { ask } from './api';
import { onServerChange, placeItem } from './server';

const REFRESH = 'badge';

const chatsSchema = z.array(z.object({ id: z.number() }));

const unreadSchema = z.object({
  chats: chatsSchema,
  messages: chatsSchema,
  waiting: chatsSchema,
});

export async function showBadge() {
  const unread = await ask('/conversations/unread', unreadSchema);

  const chats = new Set(
    Object.values(unread?.data ?? {}).flatMap((group) =>
      group.map(({ id }) => id)
    )
  );

  await browser.action.setBadgeText({
    text: chats.size > 0 ? String(chats.size) : '',
  });
}

const show = () => void showBadge();

export function keepBadge() {
  void browser.action.setBadgeBackgroundColor({ color: '#f09082' });
  void browser.alarms.create(REFRESH, { periodInMinutes: 1 });

  browser.alarms.onAlarm.addListener(show);
  onServerChange(show);
  placeItem.watch(show);

  show();
}
