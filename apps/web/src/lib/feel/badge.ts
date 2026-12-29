import { unreadChatsQueryOptions } from '@/lib/data/conversations';
import { alertsFor } from '@lab/protocol/alerts';
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';

import { alertedChat, useAlertSetting } from './alerts';

async function showUnread(chats: ReadonlySet<number>) {
  if ('setAppBadge' in navigator) {
    await navigator.setAppBadge(chats.size);
  }

  const registration = await navigator.serviceWorker.ready;

  for (const notification of await registration.getNotifications()) {
    const id = alertedChat(notification.tag);

    if (id !== undefined && !chats.has(id)) {
      notification.close();
    }
  }
}

function settle(chats: ReadonlySet<number>) {
  void showUnread(chats).catch(() => undefined);
}

export function Badge() {
  const [on] = useAlertSetting();

  const { data } = useQuery({ ...unreadChatsQueryOptions, enabled: on });

  useEffect(() => {
    if (on && data) {
      const { chats, messages, waiting } = data;

      const alerts = alertsFor({
        finished: chats,
        messages,
        needsYou: waiting,
      });

      settle(new Set(alerts.map(({ id }) => id)));
    }
  }, [data, on]);

  useEffect(() => (on ? () => settle(new Set()) : undefined), [on]);

  return null;
}
