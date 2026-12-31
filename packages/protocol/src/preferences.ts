import {
  type Static,
  bool,
  int,
  obj,
  oneOf,
  opt,
  str,
} from '@earendil-works/pi-schema';

export const THEMES = ['system', 'light', 'dark'] as const;

export const FONTS = ['inter', 'system', 'serif', 'rounded', 'mono'] as const;

export const FONT_NAME = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,63}$/u;

export const FONT_SIZE = { default: 16, max: 24, min: 12 };

export const CHAT_SORTS = ['activity', 'created', 'title'] as const;

export const FOLLOW_UPS = ['steer', 'queue'] as const;

export type FollowUp = (typeof FOLLOW_UPS)[number];

export const SHORTCUT_COMMANDS = ['new-chat', 'search', 'settings'] as const;

export type ShortcutCommand = (typeof SHORTCUT_COMMANDS)[number];

export type Shortcuts = Partial<Record<ShortcutCommand, string>>;

export const WELCOMES = ['none', 'setup', 'waiting', 'seen'] as const;

export type Welcome = (typeof WELCOMES)[number];

export const FLAGS = ['words'] as const;

export type Flag = (typeof FLAGS)[number];

export type Flags = Partial<Record<Flag, boolean>>;

export const settings = obj(
  {
    chatSort: opt(oneOf(CHAT_SORTS)),
    codeFont: opt(str()),
    font: opt(str()),
    fontSize: opt(int()),
    lineNumbers: opt(bool()),
    theme: opt(oneOf(THEMES)),
  },
  { open: true }
);

type Settings = Required<Static<typeof settings>>;

export type Setting = keyof Settings;

export type Preferences = Settings & {
  developerMode: boolean;
  flags: Flags;
  followUp: FollowUp;
  hints: string[];
  scene: string;
  shortcuts: Shortcuts;
  welcome: Welcome;
};

export const defaultPreferences: Preferences = {
  chatSort: 'activity',
  codeFont: 'system',
  developerMode: false,
  flags: {},
  followUp: 'steer',
  font: 'inter',
  fontSize: FONT_SIZE.default,
  hints: [],
  lineNumbers: false,
  scene: 'auto',
  shortcuts: {},
  theme: 'system',
  welcome: 'none',
};
