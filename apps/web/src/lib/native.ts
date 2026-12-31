import { macListingSchema } from '@lab/protocol/mac';
import type { ShortcutCommand } from '@lab/protocol/preferences';
import { positionSchema } from '@lab/protocol/schemas';
import { z } from 'zod';

export type DesktopCommand = 'check-for-updates' | 'find' | ShortcutCommand;

type NativeEvents = {
  'lab:command': CustomEvent<DesktopCommand>;
  'lab:computer': CustomEvent<string>;
  'lab:download': CustomEvent<'failed' | 'saved'>;
  'lab:notification': CustomEvent<string>;
  'lab:permission': CustomEvent<NotificationPermission>;
  'lab:signed-in': CustomEvent<string>;
};

declare global {
  interface Navigator {
    standalone?: boolean;
  }

  interface Window {
    labDesktop?: {
      invoke: (
        command: string,
        args?: Record<string, unknown>
      ) => Promise<unknown>;
    };
  }

  interface WindowEventMap extends NativeEvents {}
}

const deviceSchema = z.object({
  ask: z.boolean().optional(),
  folder: z.string().nullable(),
  id: z.string(),
  name: z.string(),
});

const permissionSchema = z.enum(['default', 'denied', 'granted']);

const ignored = z.unknown();

export type DesktopDevice = z.infer<typeof deviceSchema>;

export type DesktopChat = { tag: string; title: string };

async function invoke<T>(
  reply: z.ZodType<T>,
  command: string,
  args: Record<string, unknown> = {}
) {
  return reply.parse(await window.labDesktop?.invoke(command, args));
}

export const desktop = {
  askFirst: (args: { ask: boolean }) =>
    invoke(deviceSchema, 'computer_ask', args),
  cancel: (args?: { id: string }) => invoke(ignored, 'computer_cancel', args),
  checkForUpdate: () => invoke(z.string().nullable(), 'check_for_update'),
  chooseFolder: () => invoke(deviceSchema.nullable(), 'computer_choose'),
  device: () => invoke(deviceSchema, 'computer_device'),
  installUpdate: () => invoke(ignored, 'install_update'),
  leave: () => invoke(ignored, 'computer_leave'),
  list: (args: { limit: number; path: string }) =>
    invoke(macListingSchema, 'computer_list', args),
  locate: () => invoke(positionSchema.nullable(), 'locate'),
  notificationPermission: () =>
    invoke(permissionSchema, 'notification_permission'),
  notify: (args: { body: string; tag: string; title: string }) =>
    invoke(ignored, 'notify', args),
  read: (args: { limit: number; path: string }) =>
    invoke(z.string(), 'computer_read', args),
  requestNotifications: () => invoke(permissionSchema, 'request_notifications'),
  run: (args: { command: string; id: string; timeoutMs: number }) =>
    invoke(ignored, 'computer_run', args),
  search: (args: {
    glob?: string;
    limit: number;
    path: string;
    pattern?: string;
  }) => invoke(macListingSchema, 'computer_search', args),
  setShortcuts: (args: { shortcuts: Record<ShortcutCommand, string> }) =>
    invoke(ignored, 'set_shortcuts', args),
  showActivity: (args: {
    activity: 'idle' | 'running' | 'waiting';
    finished: boolean;
    moving: boolean;
  }) => invoke(ignored, 'show_activity', args),
  showChats: (args: { running: DesktopChat[]; waiting: DesktopChat[] }) =>
    invoke(ignored, 'show_chats', args),
  write: (args: { content: string; id: string; path: string }) =>
    invoke(ignored, 'computer_write', args),
};

export function inDesktopApp() {
  return window.labDesktop !== undefined;
}

export function inHomeScreenApp() {
  return navigator.standalone === true && navigator.maxTouchPoints > 0;
}

export function sendCommand(command: DesktopCommand) {
  window.dispatchEvent(new CustomEvent('lab:command', { detail: command }));
}

export function onNative<T extends keyof NativeEvents>(
  type: T,
  listener: (detail: NativeEvents[T]['detail']) => void
) {
  const handle = ({ detail }: NativeEvents[T]) => listener(detail);

  window.addEventListener(type, handle);

  return () => window.removeEventListener(type, handle);
}
