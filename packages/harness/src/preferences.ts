import { type Static, bool, obj, oneOf, opt } from '@earendil-works/pi-schema';

export const THEMES = ['system', 'light', 'dark'] as const;

export const CHAT_SORTS = ['activity', 'created', 'title'] as const;

export const SHORTCUT_COMMANDS = ['new-chat', 'search', 'settings'] as const;

export type ShortcutCommand = (typeof SHORTCUT_COMMANDS)[number];

export type Shortcuts = Partial<Record<ShortcutCommand, string>>;

export const settings = obj(
  {
    chatSort: opt(oneOf(CHAT_SORTS)),
    lineNumbers: opt(bool()),
    theme: opt(oneOf(THEMES)),
  },
  { open: true }
);

type Settings = Required<Static<typeof settings>>;

export type Setting = keyof Settings;

export type Preferences = Settings & {
  hints: string[];
  shortcuts: Shortcuts;
};

export const defaultPreferences: Preferences = {
  chatSort: 'activity',
  hints: [],
  lineNumbers: false,
  shortcuts: {},
  theme: 'system',
};
