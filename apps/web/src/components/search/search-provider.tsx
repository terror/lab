import {
  type ProjectEditing,
  ProjectDialog,
} from '@/components/projects/project-dialog';
import { CommandDialog } from '@/components/ui/command';
import { focusNewChat, tryPrompt } from '@/lib/data/capabilities';
import { useDraft } from '@/lib/data/drafts';
import { useSeen } from '@/lib/data/hints';
import { usePreference } from '@/lib/data/preferences';
import { type DesktopCommand, onNative } from '@/lib/desktop/native';
import { useCloseOnLeave, useOpenSettings } from '@/lib/location';
import { shortcutCommand } from '@/lib/shortcuts';
import type { ShortcutCommand } from '@lab/protocol/preferences';
import { useLocation, useNavigate } from '@tanstack/react-router';
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { Palette } from './palette';

const SearchContext = createContext<{ openSearch: () => void }>({
  openSearch: () => undefined,
});

export function useSearch() {
  return useContext(SearchContext);
}

export function SearchProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const openSettings = useOpenSettings();

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ProjectEditing>();

  const [draft] = useDraft('new');
  const home = useLocation({ select: ({ pathname }) => pathname === '/' });
  const trying = useRef(false);

  const openSearch = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);

  const newChat = useCallback(() => {
    focusNewChat();
    trying.current = open;
    setOpen(false);
    void navigate({ to: '/' });
  }, [navigate, open]);

  const onTry = useCallback(
    (prompt: string) => {
      tryPrompt(prompt);
      trying.current = true;
      setOpen(false);

      if (!home) {
        void navigate({ to: '/' });
      }
    },
    [home, navigate]
  );

  useSeen('palette', open);

  useCloseOnLeave(open || editing !== undefined, () => {
    setOpen(false);
    setEditing(undefined);
  });

  const [shortcuts] = usePreference('shortcuts');

  useEffect(() => {
    const commands: Partial<Record<DesktopCommand, () => void>> = {
      'new-chat': newChat,
      search: () => setOpen((current) => !current),
      settings: () => {
        setOpen(false);
        openSettings();
      },
    } satisfies Record<ShortcutCommand, () => void>;

    const onKeyDown = (event: KeyboardEvent) => {
      const command = shortcutCommand(event, shortcuts);

      const run = command && commands[command];

      if (run) {
        event.preventDefault();
        run();
      }
    };

    const stopCommands = onNative('lab:command', (command) =>
      commands[command]?.()
    );

    window.addEventListener('keydown', onKeyDown);

    return () => {
      stopCommands();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [newChat, openSettings, shortcuts]);

  const value = useMemo(() => ({ openSearch }), [openSearch]);

  return (
    <SearchContext.Provider value={value}>
      {children}
      <CommandDialog
        className='top-search-anchor rounded-2xl! sm:max-w-xl'
        description='Search chats, projects, apps, scheduled tasks, files, and settings'
        onCloseAutoFocus={(event) => {
          if (trying.current) {
            trying.current = false;
            event.preventDefault();
          }
        }}
        onOpenChange={setOpen}
        open={open}
        title='Search'
      >
        <Palette
          drafted={draft.trim() !== ''}
          onDone={close}
          onNewChat={newChat}
          onNewProject={() => {
            close();
            setEditing({ kind: 'new' });
          }}
          onTry={onTry}
          open={open}
        />
      </CommandDialog>
      <ProjectDialog
        editing={editing}
        onClose={() => setEditing(undefined)}
        onCreated={(project) =>
          void navigate({
            params: { projectId: project.id },
            to: '/projects/$projectId',
          })
        }
      />
    </SearchContext.Provider>
  );
}
