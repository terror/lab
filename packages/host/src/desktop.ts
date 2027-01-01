import { z } from 'zod';

import type { Call, Listen, Shell } from './host';

type DesktopWindow = EventTarget & {
  labDesktop?: {
    invoke: (
      command: string,
      args: Record<string, unknown>
    ) => Promise<unknown>;
  };
};

const json = z.string().transform((text): unknown => JSON.parse(text));

export function desktopShell(target: DesktopWindow): Shell | undefined {
  const { labDesktop } = target;

  if (!labDesktop) {
    return undefined;
  }

  const command =
    (name: string): Call =>
    (input) =>
      labDesktop.invoke(name, { ...input });

  const message =
    (name: string, schema: z.ZodType = z.unknown()): Listen =>
    (listener) => {
      const handle = (event: Event) => {
        if (event instanceof CustomEvent) {
          listener(schema.parse(event.detail));
        }
      };

      target.addEventListener(name, handle);

      return () => target.removeEventListener(name, handle);
    };

  return {
    abilities: ['pages.open', 'sites.visit'],
    calls: {
      'activity.show': command('show_activity'),
      'ask.change': command('change_ask_shortcut'),
      'ask.close': command('ask_close'),
      'ask.open': command('ask_open'),
      'ask.shortcut': command('ask_shortcut'),
      'chats.show': command('show_chats'),
      'computer.ask': command('computer_ask'),
      'computer.cancel': command('computer_cancel'),
      'computer.choose': command('computer_choose'),
      'computer.device': command('computer_device'),
      'computer.leave': command('computer_leave'),
      'computer.list': command('computer_list'),
      'computer.read': command('computer_read'),
      'computer.run': command('computer_run'),
      'computer.search': command('computer_search'),
      'computer.write': command('computer_write'),
      'notifications.permission': command('notification_permission'),
      'notifications.request': command('request_notifications'),
      'notifications.show': command('notify'),
      'position.read': command('locate'),
      'shortcuts.set': command('set_shortcuts'),
      'update.check': command('check_for_update'),
      'update.install': command('install_update'),
    },
    events: {
      'computer.progressed': message('lab:computer', json),
      'download.ended': message('lab:download'),
      'menu.picked': message('lab:command'),
      'notification.opened': message('lab:notification'),
      'sign-in.finished': message('lab:signed-in'),
    },
  };
}
