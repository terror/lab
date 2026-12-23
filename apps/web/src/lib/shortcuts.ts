import { inDesktopApp } from './native';

export function newChatKeys() {
  return inDesktopApp() ? ['⌘', 'N'] : ['⌘', '⇧', 'O'];
}

export const searchKeys = ['⌘', 'K'];

export const settingsKeys = ['⌘', ','];

const commands: Record<string, string> = {
  Comma: 'settings',
  KeyK: 'search',
  'shift+KeyO': 'new-chat',
};

export function shortcutCommand({
  code,
  ctrlKey,
  metaKey,
  shiftKey,
}: KeyboardEvent) {
  const key = `${shiftKey ? 'shift+' : ''}${code}`;

  if (metaKey && key === 'KeyN' && inDesktopApp()) {
    return 'new-chat';
  }

  return metaKey || ctrlKey ? commands[key] : undefined;
}
