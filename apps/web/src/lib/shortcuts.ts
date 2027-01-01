import { host } from '@/lib/host';
import {
  SHORTCUT_COMMANDS,
  type ShortcutCommand,
  type Shortcuts,
} from '@lab/protocol/preferences';
import { shortcutSchema } from '@lab/protocol/schemas';

export const shortcutLabels: Record<ShortcutCommand, string> = {
  'new-chat': 'New chat',
  search: 'Search',
  settings: 'Settings',
};

const symbols: Record<string, string> = {
  Alt: '⌥',
  Backslash: '\\',
  BracketLeft: '[',
  BracketRight: ']',
  CmdOrCtrl: '⌘',
  Comma: ',',
  Control: '⌃',
  Equal: '=',
  Minus: '-',
  Period: '.',
  Quote: "'",
  Semicolon: ';',
  Shift: '⇧',
  Slash: '/',
};

const reserved =
  /^CmdOrCtrl\+(BracketLeft|BracketRight|Key[ACFHMNQRTVWXZ]|Alt\+KeyH|Shift\+(Key[NQTWZ]|Digit[345]))$/;

const askShortcut =
  /^(?=.*(Alt|Control)\+)(Control\+)?(Alt\+)?(Shift\+)?(CmdOrCtrl\+)?(Key[A-Z]|Digit[0-9]|Backslash|BracketLeft|BracketRight|Comma|Equal|Minus|Period|Quote|Semicolon|Slash|Space)$/;

const modifiers = new Set(['Alt', 'Control', 'Meta', 'Shift']);

function defaultShortcuts(command: ShortcutCommand) {
  const defaults: Record<ShortcutCommand, [string, ...string[]]> = {
    'new-chat': host.can('shortcuts.set')
      ? ['CmdOrCtrl+KeyN', 'CmdOrCtrl+Shift+KeyO']
      : ['CmdOrCtrl+Shift+KeyO'],
    search: ['CmdOrCtrl+KeyK'],
    settings: ['CmdOrCtrl+Comma'],
  };

  return defaults[command];
}

function activeShortcuts(
  command: ShortcutCommand,
  changed: Shortcuts
): [string, ...string[]] {
  const shortcut = changed[command];

  return shortcut ? [shortcut] : defaultShortcuts(command);
}

function commandFor(shortcut: string, changed: Shortcuts) {
  return SHORTCUT_COMMANDS.find((command) =>
    activeShortcuts(command, changed).includes(shortcut)
  );
}

function pressedShortcut({
  altKey,
  code,
  ctrlKey,
  metaKey,
  shiftKey,
}: KeyboardEvent) {
  const command = host.can('shortcuts.set')
    ? metaKey && !ctrlKey
    : metaKey || ctrlKey;

  return shortcutSchema.safeParse(
    [
      ...(command ? ['CmdOrCtrl'] : []),
      ...(altKey ? ['Alt'] : []),
      ...(shiftKey ? ['Shift'] : []),
      code,
    ].join('+')
  ).data;
}

export function currentShortcuts(
  changed: Shortcuts
): Record<ShortcutCommand, string> {
  return {
    'new-chat': activeShortcuts('new-chat', changed)[0],
    search: activeShortcuts('search', changed)[0],
    settings: activeShortcuts('settings', changed)[0],
  };
}

export function shortcutKeys(shortcut: string) {
  return shortcut
    .split('+')
    .map((part) => symbols[part] ?? part.replace(/^(Key|Digit)/, ''));
}

const ariaNames: Record<string, string> = {
  '⇧': 'Shift',
  '⌘': 'Meta',
  '⌥': 'Alt',
};

export function ariaShortcut(keys: string[]) {
  return keys.map((key) => ariaNames[key] ?? key).join('+');
}

export function findPressed(event: KeyboardEvent) {
  return pressedShortcut(event) === 'CmdOrCtrl+KeyF';
}

export function shortcutCommand(event: KeyboardEvent, changed: Shortcuts) {
  const shortcut = pressedShortcut(event);

  return shortcut && commandFor(shortcut, changed);
}

type ShortcutChange =
  | { error: string; kind: 'refused' }
  | { kind: 'changed'; shortcuts: Shortcuts }
  | { kind: 'waiting' };

export function changeShortcut(
  command: ShortcutCommand,
  event: KeyboardEvent,
  changed: Shortcuts
): ShortcutChange {
  if (modifiers.has(event.key)) {
    return { kind: 'waiting' };
  }

  const shortcut = pressedShortcut(event);

  if (!shortcut) {
    return {
      error: 'Use ⌘ with a letter, number, or symbol.',
      kind: 'refused',
    };
  }

  const keys = shortcutKeys(shortcut).join('');

  const { [command]: _, ...others } = changed;

  const taken = commandFor(shortcut, changed);

  if (taken && taken !== command) {
    return {
      error: `${keys} is already used for ${shortcutLabels[taken]}.`,
      kind: 'refused',
    };
  }

  if (shortcut === defaultShortcuts(command)[0]) {
    return { kind: 'changed', shortcuts: others };
  }

  if (reserved.test(shortcut)) {
    return {
      error: `${keys} is already used by your Mac or browser.`,
      kind: 'refused',
    };
  }

  return {
    kind: 'changed',
    shortcuts: { ...others, [command]: shortcut },
  };
}

type AskShortcutChange =
  | { error: string; kind: 'refused' }
  | { kind: 'changed'; shortcut: string | null }
  | { kind: 'waiting' };

export function changeAskShortcut({
  altKey,
  code,
  ctrlKey,
  key,
  metaKey,
  shiftKey,
}: KeyboardEvent): AskShortcutChange {
  if (modifiers.has(key)) {
    return { kind: 'waiting' };
  }

  if (key === 'Backspace') {
    return { kind: 'changed', shortcut: null };
  }

  const shortcut = [
    ...(ctrlKey ? ['Control'] : []),
    ...(altKey ? ['Alt'] : []),
    ...(shiftKey ? ['Shift'] : []),
    ...(metaKey ? ['CmdOrCtrl'] : []),
    code,
  ].join('+');

  return askShortcut.test(shortcut)
    ? { kind: 'changed', shortcut }
    : {
        error: 'Use ⌥ or ⌃ with a letter, number, symbol, or Space.',
        kind: 'refused',
      };
}
