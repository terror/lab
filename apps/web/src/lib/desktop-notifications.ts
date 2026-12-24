import { z } from 'zod';

import { onNative } from './native';

const permissionSchema = z.enum(['default', 'denied', 'granted']);

const shown = new Map<string, DesktopNotification>();

class DesktopNotification extends EventTarget {
  static permission: NotificationPermission = 'default';

  static async refresh(command: string) {
    DesktopNotification.permission = permissionSchema.parse(
      await window.labDesktop?.invoke(command)
    );

    window.dispatchEvent(
      new CustomEvent('lab:permission', {
        detail: DesktopNotification.permission,
      })
    );

    return DesktopNotification.permission;
  }

  static requestPermission() {
    return DesktopNotification.refresh('request_notifications');
  }

  readonly tag: string;

  constructor(
    title: string,
    { body = '', tag = crypto.randomUUID() }: NotificationOptions = {}
  ) {
    super();

    this.tag = tag;
    shown.set(tag, this);

    void window.labDesktop?.invoke('notify', { body, tag, title });
  }

  close() {
    shown.delete(this.tag);
  }
}

export async function installDesktopNotifications() {
  Object.defineProperty(window, 'Notification', {
    configurable: true,
    value: DesktopNotification,
    writable: true,
  });

  onNative('lab:notification', (tag) =>
    shown.get(tag)?.dispatchEvent(new Event('click'))
  );

  window.addEventListener(
    'focus',
    () => void DesktopNotification.refresh('notification_permission')
  );

  await DesktopNotification.refresh('notification_permission');
}
