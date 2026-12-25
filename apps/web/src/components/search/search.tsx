import {
  type ProjectEditing,
  ProjectDialog,
} from '@/components/projects/project-dialog';
import { RetryButton } from '@/components/shared/load-error';
import {
  Command,
  CommandDialog,
  CommandGroup,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Kbd, Keys } from '@/components/ui/kbd';
import { Pills } from '@/components/ui/pills';
import { Sigil } from '@/components/ui/sigil';
import {
  focusNewChat,
  tryPrompt,
  useCapabilities,
} from '@/lib/data/capabilities';
import {
  useDraft,
  useLatestChats,
  usePinnedConversations,
  useStartChat,
} from '@/lib/data/conversations';
import { useSeen } from '@/lib/data/hints';
import { useChatModel } from '@/lib/data/models';
import { loadedItems } from '@/lib/data/paged-list';
import { usePreference } from '@/lib/data/preferences';
import { useProjects } from '@/lib/data/projects';
import { type Segment } from '@/lib/data/search';
import {
  destinationRow,
  destinations,
  type Row,
  useGo,
  useProjectNames,
  useResultGroups,
} from '@/lib/data/search-results';
import { useShortcutKeys } from '@/lib/data/shortcuts';
import { useDark } from '@/lib/feel/theme';
import { useOpenSettings } from '@/lib/location';
import { onNative } from '@/lib/native';
import { shortcutCommand } from '@/lib/shortcuts';
import { conversationTitle } from '@lab/client/chats';
import {
  type SearchScope,
  matches,
  matchesWords,
  previewRows,
  searchScopes,
} from '@lab/client/search';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { Command as CommandPrimitive } from 'cmdk';
import {
  Folder,
  FolderPlus,
  MessageSquare,
  MessageSquarePlus,
  Moon,
  Pin,
  Plus,
  Search,
  Sun,
} from 'lucide-react';
import {
  type KeyboardEvent,
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from 'react';

const SearchContext = createContext<{ openSearch: () => void }>({
  openSearch: () => undefined,
});

export function useSearch() {
  return useContext(SearchContext);
}

const RECENT = 5;

const PROJECTS = 5;

const TRIES = 2;

function Highlighted({ segments }: { segments: readonly Segment[] }) {
  return segments.map(({ match, text }, index) =>
    match ? (
      <span key={index} className='font-semibold text-foreground'>
        {text}
      </span>
    ) : (
      text
    )
  );
}

function RowIcon({ icon: Icon }: { icon: Row['icon'] }) {
  if (typeof Icon === 'string') {
    return (
      <Sigil className='mt-0.5 text-muted-foreground' kind='app' seed={Icon} />
    );
  }

  return <Icon aria-hidden='true' className='mt-0.5 text-muted-foreground' />;
}

function ResultRow({ row }: { row: Row }) {
  return (
    <CommandItem
      className='group items-start gap-2.5 rounded-lg px-2.5 py-2'
      onSelect={row.onSelect}
      value={row.key}
    >
      <RowIcon icon={row.icon} />
      <span className='flex min-w-0 flex-1 flex-col gap-0.5'>
        <span className='flex min-w-0 items-center gap-2'>
          <span className='truncate'>{row.title}</span>
          {row.chip && (
            <span className='shrink-0 rounded-full border px-2 text-xs text-muted-foreground'>
              {row.chip}
            </span>
          )}
          <span
            className='ml-auto flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground tabular-nums'
            data-slot='command-shortcut'
          >
            <span className='group-data-selected:hidden'>
              {row.keys ? <Keys keys={row.keys} /> : row.meta}
            </span>
            <span className='hidden items-center gap-1.5 group-data-selected:flex'>
              {row.verb ?? 'Open'} <Kbd>↵</Kbd>
            </span>
          </span>
        </span>
        {row.snippet && (
          <span className='truncate text-xs text-muted-foreground'>
            <Highlighted segments={row.snippet} />
          </span>
        )}
      </span>
    </CommandItem>
  );
}

function Group({ heading, rows }: { heading: string; rows: readonly Row[] }) {
  if (rows.length === 0) {
    return null;
  }

  return (
    <CommandGroup heading={heading}>
      {rows.map((row) => (
        <ResultRow key={row.key} row={row} />
      ))}
    </CommandGroup>
  );
}

function useActions({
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

function useIdleGroups({
  actions,
  onDone,
  onTry,
}: {
  actions: Row[];
  onDone: () => void;
  onTry: ((prompt: string) => void) | undefined;
}) {
  const capabilities = useCapabilities(onTry !== undefined);
  const pinned = usePinnedConversations();
  const recents = useLatestChats();
  const projects = useProjects();
  const projectNames = useProjectNames();
  const go = useGo(onDone);
  const shortcutKeys = useShortcutKeys();

  const pinnedChats = loadedItems(pinned);

  const pinnedIds = new Set(pinnedChats.map(({ id }) => id));

  const recent: Row[] = [
    ...pinnedChats.map((chat) => ({ chat, icon: Pin })),
    ...loadedItems(recents)
      .filter(({ id }) => !pinnedIds.has(id))
      .map((chat) => ({ chat, icon: MessageSquare })),
  ]
    .slice(0, RECENT)
    .map(({ chat, icon }) => ({
      chip:
        chat.projectId === null ? undefined : projectNames.get(chat.projectId),
      icon,
      key: `recent-${chat.id}`,
      onSelect: () => go.chat(chat.id),
      title: conversationTitle(chat.title),
    }));

  const destinationRows: Row[] = [
    ...destinations.map((destination) =>
      destinationRow(destination, go, shortcutKeys)
    ),
    ...(projects.data?.projects ?? []).slice(0, PROJECTS).map((project) => ({
      icon: Folder,
      key: `go-project-${project.id}`,
      onSelect: () => go.project(project.id),
      title: project.name,
    })),
  ];

  const tries: Row[] = (onTry ? (capabilities ?? []) : [])
    .filter(({ prompt, tried }) => prompt !== undefined && !tried)
    .slice(0, TRIES)
    .map(({ icon, id, label, prompt = '' }) => ({
      icon,
      key: `try-${id}`,
      onSelect: () => onTry?.(prompt),
      title: label,
      verb: 'Try',
    }));

  return {
    groups: [
      { heading: 'Recent', rows: recent },
      { heading: 'Try', rows: tries },
      { heading: 'Go to', rows: destinationRows },
      { heading: 'Actions', rows: actions },
    ],
    loading: pinned.status === 'loading' || recents.status === 'loading',
  };
}

function ScopePills({
  counts,
  onScope,
  scope,
}: {
  counts: Record<SearchScope, number>;
  onScope: (scope: SearchScope | 'all') => void;
  scope: SearchScope | 'all';
}) {
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);

  const pills = [
    { count: total, label: 'All', value: 'all' as const },
    ...searchScopes
      .filter(({ id }) => counts[id] > 0)
      .map(({ id, label }) => ({ count: counts[id], label, value: id })),
  ];

  return (
    <Pills
      className='overflow-x-auto px-2.5 py-1.5'
      label='Scope'
      onValueChange={onScope}
      options={pills}
      value={scope}
    />
  );
}

function Footer({ ask, scope }: { ask: boolean; scope: boolean }) {
  const hints: [string[], string, boolean][] = [
    [['↑', '↓'], 'navigate', true],
    [['↵'], 'open', true],
    [['⇥'], 'scope', scope],
    [['⌘', '↵'], 'ask Lab', ask],
    [['esc'], 'close', true],
  ];

  return (
    <div className='flex h-9 items-center gap-4 border-t px-4 text-xs text-muted-foreground pointer-coarse:hidden'>
      {hints
        .filter(([, , shown]) => shown)
        .map(([keys, label]) => (
          <span key={label} className='flex items-center gap-1.5'>
            <Keys keys={keys} />
            {label}
          </span>
        ))}
    </div>
  );
}

type Choice =
  | { key?: string; kind: 'browsing' }
  | { key?: string; kind: 'opening'; query: string };

function Palette({
  drafted,
  onDone,
  onNewChat,
  onNewProject,
  onTry,
  open,
}: {
  drafted: boolean;
  onDone: () => void;
  onNewChat: () => void;
  onNewProject: () => void;
  onTry: (prompt: string) => void;
  open: boolean;
}) {
  const [model] = useChatModel();
  const [tryable] = useState(!drafted);

  const start = useStartChat({ inlineError: false });

  const [search, setSearch] = useState('');
  const [scope, setScope] = useState<SearchScope | 'all'>('all');
  const [choice, setChoice] = useState<Choice>({ kind: 'browsing' });

  const query = useDeferredValue(search.trim());

  const { failed, outdated, pending, retry, ...results } = useResultGroups(
    query,
    onDone
  );

  const actions = useActions({ onDone, onNewChat, onNewProject });

  const groups: Record<SearchScope, Row[]> = {
    ...results.groups,
    actions: actions.filter(
      ({ title, words }) => matches(title, query) || matchesWords(words, query)
    ),
  };

  const idle = useIdleGroups({
    actions,
    onDone,
    onTry: tryable ? onTry : undefined,
  });

  const counts: Record<SearchScope, number> = {
    actions: groups.actions.length,
    apps: groups.apps.length,
    chats: groups.chats.length,
    files: groups.files.length,
    pages: groups.pages.length,
    projects: groups.projects.length,
    scheduled: groups.scheduled.length,
    settings: groups.settings.length,
  };

  const shown = searchScopes.filter(
    ({ id }) => counts[id] > 0 && (scope === 'all' || scope === id)
  );

  const sections = shown.map(({ id, label }) => {
    return { ...previewRows(groups[id], scope !== 'all'), id, label };
  });

  const idleRows = query ? [] : idle.groups.flatMap(({ rows }) => rows);

  const keys = [
    ...idleRows.map(({ key }) => key),
    ...sections.flatMap(({ hidden, id, rows }) => [
      ...rows.map(({ key }) => key),
      ...(hidden > 0 ? [`more-${id}`] : []),
    ]),
    ...(query ? ['ask'] : []),
  ];

  const current = keys.find((key) => key === choice.key) ?? keys[0] ?? '';

  const highlighted = sections.find(({ rows }) =>
    rows.some(({ key }) => key === current)
  );

  const unanswered = highlighted
    ? outdated(highlighted.id)
    : query !== '' && pending && choice.key === undefined;

  const arriving = query === '' && idle.loading && choice.key === undefined;

  const settling = query !== search.trim() || unanswered || arriving;

  const visible: (SearchScope | 'all')[] = [
    'all',
    ...searchScopes.filter(({ id }) => counts[id] > 0).map(({ id }) => id),
  ];

  const scoped = visible.length > 1;

  const searchFailed = query !== '' && failed;

  const unmatched = query !== '' && !scoped && !pending && !failed;

  const ask = () => {
    const content = search.trim();

    if (!content) {
      return;
    }

    onDone();
    start.mutate({ attachments: [], content, model });
  };

  const openHighlighted = useEffectEvent(() => {
    const row = [...idleRows, ...(highlighted?.rows ?? [])].find(
      ({ key }) => key === current
    );

    if (row) {
      row.onSelect();
    } else {
      ask();
    }
  });

  if (!open && choice.kind === 'opening') {
    setChoice({ kind: 'browsing' });
  }

  const answered =
    choice.kind === 'opening' && choice.query === query && !settling && !failed;

  useEffect(() => {
    if (answered) {
      openHighlighted();
    }
  }, [answered]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) {
      return;
    }

    if (event.key === 'Enter' && event.metaKey) {
      event.preventDefault();
      ask();
    }

    if (event.key === 'Enter' && !event.metaKey && settling) {
      event.preventDefault();
      setChoice({ key: choice.key, kind: 'opening', query: search.trim() });
    }

    if (event.key === 'Tab' && query && scoped) {
      event.preventDefault();

      setChoice({ kind: 'browsing' });

      const index = visible.indexOf(scope);
      const step = event.shiftKey ? -1 : 1;

      setScope(
        visible[(index + step + visible.length) % visible.length] ?? 'all'
      );
    }
  };

  return (
    <Command
      label='Search Lab'
      onKeyDown={onKeyDown}
      onValueChange={(key) => {
        if (key !== current) {
          setChoice({ key, kind: 'browsing' });
        }
      }}
      shouldFilter={false}
      value={current}
    >
      <div className='flex h-12 items-center gap-3 px-4'>
        <Search aria-hidden='true' className='size-4 text-muted-foreground' />
        <CommandPrimitive.Input
          className='flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground'
          onValueChange={(value) => {
            setSearch(value);
            setScope('all');
            setChoice({ kind: 'browsing' });
          }}
          placeholder='Search Lab'
          value={search}
        />
      </div>
      <div className='h-px bg-border' />
      {scoped && (
        <ScopePills counts={counts} onScope={setScope} scope={scope} />
      )}
      {searchFailed && (
        <div className='flex items-center justify-between gap-2 pt-2 pr-2.5 pl-5'>
          <p className='truncate text-sm text-muted-foreground'>
            Couldn’t search for “{query}”.
          </p>
          <RetryButton
            onKeyDown={(event) => event.stopPropagation()}
            onRetry={retry}
            variant='quiet'
          />
        </div>
      )}
      {unmatched && (
        <p className='truncate px-5 pt-3 pb-1 text-sm text-muted-foreground'>
          No matches for “{query}”.
        </p>
      )}
      <CommandList className='max-h-96 px-1.5 pb-1.5'>
        {!query &&
          idle.groups.map(({ heading, rows }) => (
            <Group key={heading} heading={heading} rows={rows} />
          ))}
        {sections.map(({ hidden, id, label, rows }) => (
          <CommandGroup key={id} heading={label}>
            {rows.map((row) => (
              <ResultRow key={row.key} row={row} />
            ))}
            {hidden > 0 && (
              <CommandItem
                className='rounded-lg px-2.5 pl-9 text-xs text-muted-foreground'
                onSelect={() => setScope(id)}
                value={`more-${id}`}
              >
                {`${hidden} more ${label.toLowerCase()}`}
                <Kbd className='ml-auto' data-slot='command-shortcut'>
                  ⇥
                </Kbd>
              </CommandItem>
            )}
          </CommandGroup>
        ))}
        {query && (
          <CommandGroup>
            <CommandItem
              className='gap-2.5 rounded-lg px-2.5 py-2'
              onSelect={ask}
              value='ask'
            >
              <MessageSquarePlus
                aria-hidden='true'
                className='text-muted-foreground'
              />
              <span className='truncate'>
                Ask Lab about <span className='font-semibold'>“{query}”</span>
              </span>
              <span className='ml-auto' data-slot='command-shortcut'>
                <Keys keys={['⌘', '↵']} />
              </span>
            </CommandItem>
          </CommandGroup>
        )}
      </CommandList>
      <Footer ask={query !== ''} scope={scoped} />
    </Command>
  );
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

  const [shortcuts] = usePreference('shortcuts');

  useEffect(() => {
    const commands: Record<string, () => void> = {
      'new-chat': newChat,
      search: () => setOpen((current) => !current),
      settings: () => {
        setOpen(false);
        openSettings();
      },
    };

    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      const run = commands[shortcutCommand(event, shortcuts) ?? ''];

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
            params: { projectId: String(project.id) },
            to: '/projects/$projectId',
          })
        }
      />
    </SearchContext.Provider>
  );
}
