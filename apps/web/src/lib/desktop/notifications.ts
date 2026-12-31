import { alertedChat } from '@/lib/feel/alerts';

import { desktop, onNative } from './native';

const shown = new Map<string, DesktopNotification>();

class DesktopNotification extends EventTarget {
  static permission: NotificationPermission = 'default';

  static async refresh(permission: Promise<NotificationPermission>) {
    DesktopNotification.permission = await permission;

    window.dispatchEvent(
      new CustomEvent('lab:permission', {
        detail: DesktopNotification.permission,
      })
    );

    return DesktopNotification.permission;
  }

  static requestPermission() {
    return DesktopNotification.refresh(desktop.requestNotifications());
  }

  readonly tag: string;

  constructor(
    title: string,
    { body = '', tag = crypto.randomUUID() }: NotificationOptions = {}
  ) {
    super();

    this.tag = tag;
    shown.set(tag, this);

    void desktop.notify({ body, tag, title });
  }

  close() {
    shown.delete(this.tag);
  }
}

export async function installDesktopNotifications(
  openChat: (id: number) => void
) {
  Object.defineProperty(window, 'Notification', {
    configurable: true,
    value: DesktopNotification,
    writable: true,
  });

  onNative('lab:notification', (tag) => {
    const notification = shown.get(tag);

    if (notification) {
      notification.dispatchEvent(new Event('click'));
      return;
    }

    const chat = alertedChat(tag);

    if (chat !== undefined) {
      openChat(chat);
    }
  });

  window.addEventListener(
    'focus',
    () => void DesktopNotification.refresh(desktop.notificationPermission())
  );

  await DesktopNotification.refresh(desktop.notificationPermission());
}
