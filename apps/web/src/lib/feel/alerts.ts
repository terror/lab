import { startPush, usesPush } from '@/lib/push';
import { usePersistentState } from '@/lib/storage';
import { alertsFor } from '@lab/protocol/alerts';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { z } from 'zod';

import { useAway } from './away';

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

export function alertTag(id: number) {
  return `lab-${id}`;
}

export function alertedChat(tag: string) {
  const id = /^lab-(\d+)$/.exec(tag)?.[1];

  return id === undefined ? undefined : Number(id);
}

export function Alerts() {
  const away = useAway();
  const [on] = useAlertSetting();
  const navigate = useNavigate();
  const sent = useRef(new Set<string>());

  useEffect(() => {
    if (on && usesPush() && alertPermission() === 'granted') {
      void startPush().catch(() => undefined);
    }
  }, [on]);

  useEffect(() => {
    if (!away || !on || usesPush() || alertPermission() !== 'granted') {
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
