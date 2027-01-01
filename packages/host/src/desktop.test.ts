import { expect, mock, test } from 'bun:test';

import { browserShell } from './browser';
import { desktopShell } from './desktop';
import { createHost } from './host';

function openDesktop(reply: unknown) {
  const invoke = mock(
    async (_command: string, _args: Record<string, unknown>) => reply
  );

  const target = Object.assign(new EventTarget(), { labDesktop: { invoke } });

  return {
    host: createHost(() => desktopShell(target) ?? browserShell),
    invoke,
    send: (type: string, detail: string) =>
      target.dispatchEvent(new CustomEvent(type, { detail })),
  };
}

test('calls reach the desktop app and their replies are checked', async () => {
  const { host, invoke } = openDesktop('granted');

  expect(await host.call('notifications.permission')).toBe('granted');

  await host.call('computer.cancel', { id: 'foo' });

  await expect(host.call('computer.device')).rejects.toThrow();

  expect(invoke.mock.calls).toEqual([
    ['notification_permission', {}],
    ['computer_cancel', { id: 'foo' }],
    ['computer_device', {}],
  ]);
});

test('the desktop app’s events arrive until you stop listening', () => {
  const { host, send } = openDesktop(null);

  const picked = mock();
  const progressed = mock();

  const stop = host.on('menu.picked', picked);

  host.on('computer.progressed', progressed);

  send('lab:command', 'find');
  send('lab:computer', '{"id":"foo","exitCode":0}');

  stop();

  send('lab:command', 'search');

  expect({
    picked: picked.mock.calls,
    progressed: progressed.mock.calls,
  }).toEqual({
    picked: [['find']],
    progressed: [[{ exitCode: 0, id: 'foo' }]],
  });
});

test('a page can ask what its window does', async () => {
  const browser = createHost(
    () => desktopShell(new EventTarget()) ?? browserShell
  );

  const { host } = openDesktop(null);

  const names = ['position.read', 'menu.picked', 'page.find'] as const;

  expect({
    browser: names.map(browser.can),
    desktop: names.map(host.can),
  }).toEqual({
    browser: [false, false, true],
    desktop: [true, true, false],
  });

  await expect(browser.call('position.read')).rejects.toThrow();
});

test('a desktop app that lists its commands does only those', async () => {
  const invoke = mock(async () => null);

  const host = createHost(
    () =>
      desktopShell(
        Object.assign(new EventTarget(), {
          labDesktop: { commands: ['locate'], invoke },
        })
      ) ?? browserShell
  );

  expect([host.can('position.read'), host.can('computer.run')]).toEqual([
    true,
    false,
  ]);

  await expect(host.call('update.check')).rejects.toThrow();

  expect(invoke).not.toHaveBeenCalled();
});
