import { labPlaceSchema, panelFilesSchema } from '@lab/protocol/extension';
import { macListingSchema } from '@lab/protocol/mac';
import { SHORTCUT_COMMANDS } from '@lab/protocol/preferences';
import { positionSchema } from '@lab/protocol/schemas';
import { z } from 'zod';

const nothing = z.undefined();

const ignored = z.unknown();

const chatsSchema = z.array(z.object({ tag: z.string(), title: z.string() }));

const deviceSchema = z.object({
  ask: z.boolean(),
  folder: z.string().nullable(),
  id: z.string(),
  name: z.string(),
});

const permissionSchema = z.enum(['default', 'denied', 'granted']);

const pathSchema = z.object({ limit: z.number(), path: z.string() });

/** What a page can ask the window it is in to do. */
export const calls = {
  'activity.show': {
    input: z.object({
      activity: z.enum(['idle', 'running', 'waiting']),
      finished: z.boolean(),
      moving: z.boolean(),
    }),
    reply: ignored,
  },
  'ask.change': {
    input: z.object({ shortcut: z.string().nullable() }),
    reply: ignored,
  },
  'ask.close': { input: nothing, reply: ignored },
  'ask.open': {
    input: z.object({ tag: z.string() }).optional(),
    reply: ignored,
  },
  'ask.shortcut': { input: nothing, reply: z.string().nullable() },
  'chats.show': {
    input: z.object({ running: chatsSchema, waiting: chatsSchema }),
    reply: ignored,
  },
  'computer.ask': {
    input: z.object({ ask: z.boolean() }),
    reply: deviceSchema,
  },
  'computer.cancel': {
    input: z.object({ id: z.string() }).optional(),
    reply: ignored,
  },
  'computer.choose': { input: nothing, reply: deviceSchema.nullable() },
  'computer.device': { input: nothing, reply: deviceSchema },
  'computer.leave': { input: nothing, reply: ignored },
  'computer.list': { input: pathSchema, reply: macListingSchema },
  'computer.read': { input: pathSchema, reply: z.string() },
  'computer.run': {
    input: z.object({
      command: z.string(),
      id: z.string(),
      timeoutMs: z.number(),
    }),
    reply: ignored,
  },
  'computer.search': {
    input: pathSchema.extend({
      glob: z.string().optional(),
      pattern: z.string().optional(),
    }),
    reply: macListingSchema,
  },
  'computer.write': {
    input: z.object({ content: z.string(), id: z.string(), path: z.string() }),
    reply: ignored,
  },
  'notifications.permission': { input: nothing, reply: permissionSchema },
  'notifications.request': { input: nothing, reply: permissionSchema },
  'notifications.show': {
    input: z.object({ body: z.string(), tag: z.string(), title: z.string() }),
    reply: ignored,
  },
  'place.show': { input: labPlaceSchema, reply: ignored },
  'position.read': { input: nothing, reply: positionSchema.nullable() },
  'shortcuts.set': {
    input: z.object({
      shortcuts: z.record(z.enum(SHORTCUT_COMMANDS), z.string()),
    }),
    reply: ignored,
  },
  'update.check': { input: nothing, reply: z.string().nullable() },
  'update.install': { input: nothing, reply: ignored },
};

/** What the window tells the page. */
export const events = {
  'computer.progressed': z.union([
    z.object({ exitCode: z.number(), id: z.string() }),
    z.object({ id: z.string(), output: z.string() }),
  ]),
  'download.ended': z.enum(['failed', 'saved']),
  'files.added': panelFilesSchema,
  'menu.picked': z.enum(['check-for-updates', 'find', ...SHORTCUT_COMMANDS]),
  'notification.opened': z.string(),
  'sign-in.finished': z.string(),
};

/** What a browser tab does by itself and some windows can't. */
export const abilities = [
  'apps.open',
  'page.find',
  'pages.open',
  'sites.visit',
  'worker.install',
] as const;

export type CallName = keyof typeof calls;

export type EventName = keyof typeof events;

export type Ability = (typeof abilities)[number];

export type Name = Ability | CallName | EventName;

export type Inputs = {
  [T in CallName]: z.input<(typeof calls)[T]['input']>;
};

export type Replies = {
  [T in CallName]: z.output<(typeof calls)[T]['reply']>;
};

export type Details = {
  [T in EventName]: z.output<(typeof events)[T]>;
};
