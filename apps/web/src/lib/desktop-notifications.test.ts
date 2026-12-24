import { afterEach, expect, test, vi } from 'vitest';

import { installDesktopNotifications } from './desktop-notifications';
import { showAlert } from './feel/alerts';

const browser = window.Notification;

afterEach(() => {
  delete window.labDesktop;
  window.Notification = browser;
});

function click() {
  window.dispatchEvent(new CustomEvent('lab:notification', { detail: 'baz' }));
}

test('notifications go through the desktop app', async () => {
  const answers: Record<string, string> = {
    notification_permission: 'default',
    request_notifications: 'granted',
  };

  const invoke = vi.fn((command: string, _args?: Record<string, unknown>) =>
    Promise.resolve(answers[command])
  );

  window.labDesktop = { invoke };

  await installDesktopNotifications();

  const before = Notification.permission;

  await Notification.requestPermission();

  const opened = vi.fn();

  showAlert('foo', { body: 'bar', tag: 'baz' }, opened);

  click();
  click();

  expect({
    after: Notification.permission,
    before,
    opened: opened.mock.calls.length,
    sent: invoke.mock.calls.find(([command]) => command === 'notify'),
  }).toEqual({
    after: 'granted',
    before: 'default',
    opened: 1,
    sent: ['notify', { body: 'bar', tag: 'baz', title: 'foo' }],
  });
});
