import { runEndingTitles } from '@/lib/chat/run-failure';
import { usePersistentState } from '@/lib/storage';
import { conversationTitle } from '@lab/client/chats';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { z } from 'zod';

import { finishedKey, useAway, waitingKey } from './away';

type Away = NonNullable<ReturnType<typeof useAway>>;

type Alert = { body: string; id: number; key: string; title: string };

export function useAlertSetting() {
  return usePersistentState('alerts', z.boolean(), false);
}

export function alertPermission(): NotificationPermission | 'unsupported' {
  return 'Notification' in window ? Notification.permission : 'unsupported';
}

export function showAlert(
  title: string,
  options: NotificationOptions,
  onClick?: () => void
) {
  try {
    const alert = new Notification(title, options);

    alert.addEventListener('click', () => {
      window.focus();
      onClick?.();
      alert.close();
    });

    return true;
  } catch {
    return false;
  }
}

function alertTag(id: number) {
  return `lab-${id}`;
}

export function alertedChat(tag: string) {
  const id = /^lab-(\d+)$/.exec(tag)?.[1];

  return id === undefined ? undefined : Number(id);
}

function wanted(ask: Away['needsYou'][number]['ask']) {
  if (!ask) {
    return '';
  }

  return ask.kind === 'approval' ? ask.action : ask.question;
}

function alertsFor({ finished, needsYou }: Away): Alert[] {
  return [
    ...needsYou.map((chat) => ({
      body: wanted(chat.ask),
      id: chat.id,
      key: waitingKey(chat),
      title: `Needs you · ${conversationTitle(chat.title)}`,
    })),
    ...finished.map((chat) => ({
      body: chat.failure ? runEndingTitles[chat.failure] : chat.preview,
      id: chat.id,
      key: finishedKey(chat),
      title: `${chat.failure ? 'Didn’t finish' : 'Done'} · ${conversationTitle(chat.title)}`,
    })),
  ];
}

export function Alerts() {
  const away = useAway();
  const [on] = useAlertSetting();
  const navigate = useNavigate();
  const sent = useRef(new Set<string>());

  useEffect(() => {
    if (!away || !on || alertPermission() !== 'granted') {
      return;
    }

    for (const { body, id, key, title } of alertsFor(away)) {
      if (!sent.current.has(key)) {
        sent.current.add(key);

        showAlert(title, { body, tag: alertTag(id) }, () => {
          void navigate({ params: { id }, to: '/c/$id' });
        });
      }
    }
  }, [away, navigate, on]);

  return null;
}
