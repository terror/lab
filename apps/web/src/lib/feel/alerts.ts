import { conversationTitle } from '@/lib/data/conversations';
import { usePersistentState } from '@/lib/storage';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { z } from 'zod';

import { useAway } from './away';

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

function wanted(ask: Away['needsYou'][number]['ask']) {
  if (!ask) {
    return '';
  }

  return ask.kind === 'approval' ? ask.action : ask.question;
}

function alertsFor({ finished, needsYou }: Away): Alert[] {
  return [
    ...needsYou.map(({ ask, id, title }) => ({
      body: wanted(ask),
      id,
      key: `${id} ${ask?.callId}`,
      title: `Needs you · ${conversationTitle(title)}`,
    })),
    ...finished.map(({ finishedAt, id, preview, title }) => ({
      body: preview,
      id,
      key: `${id} ${finishedAt}`,
      title: `Done · ${conversationTitle(title)}`,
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

        showAlert(title, { body, tag: `lab-${id}` }, () => {
          void navigate({ params: { id }, to: '/c/$id' });
        });
      }
    }
  }, [away, navigate, on]);

  return null;
}
