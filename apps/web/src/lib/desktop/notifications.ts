import { alertedChat } from '@/lib/feel/alerts';
import { host } from '@/lib/host';

const PERMISSION = 'lab:permission';

const shown = new Map<string, DesktopNotification>();

class DesktopNotification extends EventTarget {
  static permission: NotificationPermission = 'default';

  static async refresh(permission: Promise<NotificationPermission>) {
    DesktopNotification.permission = await permission;

    window.dispatchEvent(new Event(PERMISSION));

    return DesktopNotification.permission;
  }

  static requestPermission() {
    return DesktopNotification.refresh(host.call('notifications.request'));
  }

  readonly tag: string;

  constructor(
    title: string,
    { body = '', tag = crypto.randomUUID() }: NotificationOptions = {}
  ) {
    super();

    this.tag = tag;
    shown.set(tag, this);

    void host.call('notifications.show', { body, tag, title });
  }

  close() {
    shown.delete(this.tag);
  }
}

export function onPermissionChange(listener: () => void) {
  window.addEventListener(PERMISSION, listener);

  return () => window.removeEventListener(PERMISSION, listener);
}

export async function installDesktopNotifications(
  openChat: (id: number) => void
) {
  Object.defineProperty(window, 'Notification', {
    configurable: true,
    value: DesktopNotification,
    writable: true,
  });

  host.on('notification.opened', (tag) => {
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
    () =>
      void DesktopNotification.refresh(host.call('notifications.permission'))
  );

  await DesktopNotification.refresh(host.call('notifications.permission'));
}
