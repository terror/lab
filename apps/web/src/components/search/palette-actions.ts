import { usePreference } from '@/lib/data/preferences';
import type { Row } from '@/lib/data/search-results';
import { useShortcutKeys } from '@/lib/data/shortcuts';
import { useDark } from '@/lib/feel/theme';
import { FolderPlus, Moon, Plus, Sun } from 'lucide-react';

export function useActions({
  onDone,
  onNewChat,
  onNewProject,
}: {
  onDone: () => void;
  onNewChat: () => void;
  onNewProject: () => void;
}): (Row & { words: string[] })[] {
  const shortcutKeys = useShortcutKeys();
  const [, setTheme] = usePreference('theme');

  const dark = useDark();

  return [
    {
      icon: Plus,
      key: 'new-chat',
      keys: shortcutKeys['new-chat'],
      onSelect: onNewChat,
      title: 'New chat',
      words: ['start chat', 'create chat'],
    },
    {
      icon: FolderPlus,
      key: 'new-project',
      onSelect: onNewProject,
      title: 'New project',
      words: ['start project', 'create project', 'add project'],
    },
    {
      icon: dark ? Sun : Moon,
      key: 'theme',
      onSelect: () => {
        setTheme(dark ? 'light' : 'dark');
        onDone();
      },
      title: dark ? 'Switch to light theme' : 'Switch to dark theme',
      words: ['dark mode', 'light mode'],
    },
  ];
}
