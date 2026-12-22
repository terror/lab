import {
  type ProjectEditing,
  ProjectDialog,
} from '@/components/project-dialog';
import {
  Command,
  CommandDialog,
  CommandGroup,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Kbd } from '@/components/ui/kbd';
import { Pills } from '@/components/ui/pills';
import { tryPrompt, useCapabilities } from '@/lib/capabilities';
import {
  conversationTitle,
  useDraft,
  useLatestChats,
  usePinnedConversations,
  useStartChat,
} from '@/lib/conversations';
import { useSeen } from '@/lib/hints';
import { useChatModel } from '@/lib/models';
import { type PagePath, pages } from '@/lib/pages';
import { useProjects } from '@/lib/projects';
import { type Segment, useWorkspaceSearch } from '@/lib/search';
import {
  type SettingsSection,
  settingsSectionInfo,
  useSettingsSections,
} from '@/lib/settings';
import { useDark, useTheme } from '@/lib/theme';
import { ago, untilRun } from '@/lib/time';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { Command as CommandPrimitive } from 'cmdk';
import {
  Clock,
  File,
  Folder,
  FolderPlus,
  type LucideIcon,
  MessageSquare,
  MessageSquarePlus,
  Moon,
  Pin,
  Plus,
  Search,
  Settings,
  Sun,
  Trash2,
} from 'lucide-react';
import {
  type KeyboardEvent,
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useDeferredValue,
  useEffect,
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

type Scope =
  | 'chats'
  | 'files'
  | 'pages'
  | 'projects'
  | 'scheduled'
  | 'settings';

const scopes: { id: Scope; label: string }[] = [
  { id: 'pages', label: 'Go to' },
  { id: 'chats', label: 'Chats' },
  { id: 'projects', label: 'Projects' },
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'files', label: 'Files' },
  { id: 'settings', label: 'Settings' },
];

const PREVIEW = 3;

const RECENT = 5;

const PROJECTS = 5;

const TRIES = 2;

type Destination = {
  icon: LucideIcon;
  key: string;
  keys?: string[];
  section?: SettingsSection;
  title: string;
  to: PagePath | '/settings';
};

const destinations: Destination[] = [
  ...Object.values(pages)
    .map(({ icon, title, to }) => ({ icon, key: to.slice(1), title, to }))
    .toSorted((a, b) => a.title.localeCompare(b.title)),
  {
    icon: Trash2,
    key: 'trash',
    section: 'trash',
    title: 'Trash',
    to: '/settings',
  },
  {
    icon: Settings,
    key: 'settings',
    keys: ['⌘', ','],
    title: 'Settings',
    to: '/settings',
  },
];

type Row = {
  chip?: string;
  icon: LucideIcon;
  key: string;
  keys?: string[];
  meta?: string;
  onSelect: () => void;
  snippet?: Segment[] | null;
  title: string;
  verb?: string;
};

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

function Keys({ keys }: { keys: readonly string[] }) {
  return (
    <span className='flex gap-0.5'>
      {keys.map((key) => (
        <Kbd key={key}>{key}</Kbd>
      ))}
    </span>
  );
}

function ResultRow({ row }: { row: Row }) {
  const Icon = row.icon;

  return (
    <CommandItem
      className='group items-start gap-2.5 rounded-lg px-2.5 py-2'
      onSelect={row.onSelect}
      value={row.key}
    >
      <Icon aria-hidden='true' className='mt-0.5 text-muted-foreground' />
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

function useGo(onDone: () => void) {
  const navigate = useNavigate();

  return useMemo(
    () => ({
      chat: (id: number) => {
        onDone();
        void navigate({ params: { id }, to: '/c/$id' });
      },
      project: (id: number) => {
        onDone();
        void navigate({
          params: { projectId: String(id) },
          to: '/projects/$projectId',
        });
      },
      route: (to: '/' | PagePath | '/settings') => {
        onDone();
        void navigate({ to });
      },
      settings: (section: SettingsSection) => {
        onDone();
        void navigate({ search: { section }, to: '/settings' });
      },
    }),
    [navigate, onDone]
  );
}

function destinationRow(
  { icon, key, keys, section, title, to }: Destination,
  go: ReturnType<typeof useGo>
): Row {
  return {
    icon,
    key: `go-${key}`,
    keys,
    onSelect: () => (section ? go.settings(section) : go.route(to)),
    title,
  };
}

function matches(text: string, query: string) {
  return query !== '' && text.toLowerCase().includes(query.toLowerCase());
}

function useProjectNames() {
  const projects = useProjects();

  return useMemo(
    () =>
      new Map(
        (projects.data?.projects ?? []).map(({ id, name }) => [id, name])
      ),
    [projects.data]
  );
}

function useResultGroups(query: string, onDone: () => void) {
  const results = useWorkspaceSearch(query);
  const projectNames = useProjectNames();
  const go = useGo(onDone);
  const sections = useSettingsSections();

  const data = query ? results.data : undefined;

  const groups = useMemo<Record<Scope, Row[]>>(
    () => ({
      chats: (data?.chats ?? []).map((chat) => ({
        chip:
          chat.projectId === null
            ? undefined
            : projectNames.get(chat.projectId),
        icon: MessageSquare,
        key: `chat-${chat.id}`,
        meta: ago(chat.updatedAt),
        onSelect: () => go.chat(chat.id),
        snippet: chat.snippet,
        title: conversationTitle(chat.title),
      })),
      files: (data?.files ?? []).map((file) => ({
        icon: File,
        key: `file-${file.id}`,
        meta: ago(file.createdAt),
        onSelect: () => go.route('/library'),
        title: file.name,
      })),
      pages: destinations
        .filter(({ title }) => matches(title, query))
        .map((destination) => destinationRow(destination, go)),
      projects: (data?.projects ?? []).map((project) => ({
        icon: Folder,
        key: `project-${project.id}`,
        meta: `${project.chats} ${project.chats === 1 ? 'chat' : 'chats'}`,
        onSelect: () => go.project(project.id),
        title: project.name,
      })),
      scheduled: (data?.schedules ?? []).map((task) => ({
        icon: Clock,
        key: `scheduled-${task.id}`,
        meta:
          task.enabled && task.nextRunAt
            ? untilRun(task.nextRunAt)
            : task.description,
        onSelect: () =>
          task.conversationId === null
            ? go.route('/scheduled')
            : go.chat(task.conversationId),
        title: task.title,
      })),
      settings: sections
        .filter(
          (id) =>
            !destinations.some(({ section }) => section === id) &&
            matches(settingsSectionInfo[id].label, query)
        )
        .map((id) => ({
          icon: settingsSectionInfo[id].icon,
          key: `settings-${id}`,
          meta: 'Settings',
          onSelect: () => go.settings(id),
          title: settingsSectionInfo[id].label,
        })),
    }),
    [data, go, projectNames, query, sections]
  );

  return { failed: results.isError, groups, pending: results.isPending };
}

function EmptyQuery({
  onDone,
  onNewProject,
  onTry,
}: {
  onDone: () => void;
  onNewProject: () => void;
  onTry: ((prompt: string) => void) | undefined;
}) {
  const capabilities = useCapabilities(onTry !== undefined);
  const pinned = usePinnedConversations();
  const recents = useLatestChats();
  const projects = useProjects();
  const projectNames = useProjectNames();
  const go = useGo(onDone);
  const [, setTheme] = useTheme();

  const dark = useDark();

  const pinnedChats = pinned.data ?? [];

  const pinnedIds = new Set(pinnedChats.map(({ id }) => id));

  const recent: Row[] = [
    ...pinnedChats.map((chat) => ({ chat, icon: Pin })),
    ...(recents.data ?? [])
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
    ...destinations.map((destination) => destinationRow(destination, go)),
    ...(projects.data?.projects ?? []).slice(0, PROJECTS).map((project) => ({
      icon: Folder,
      key: `go-project-${project.id}`,
      onSelect: () => go.project(project.id),
      title: project.name,
    })),
  ];

  const actions: Row[] = [
    {
      icon: Plus,
      key: 'new-chat',
      keys: ['⌘', '⇧', 'O'],
      onSelect: () => go.route('/'),
      title: 'New chat',
    },
    {
      icon: FolderPlus,
      key: 'new-project',
      onSelect: onNewProject,
      title: 'New project',
    },
    {
      icon: dark ? Sun : Moon,
      key: 'theme',
      onSelect: () => {
        setTheme(dark ? 'light' : 'dark');
        onDone();
      },
      title: dark ? 'Switch to light theme' : 'Switch to dark theme',
    },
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

  return (
    <>
      <Group heading='Recent' rows={recent} />
      <Group heading='Try' rows={tries} />
      <Group heading='Go to' rows={destinationRows} />
      <Group heading='Actions' rows={actions} />
    </>
  );
}

function ScopePills({
  counts,
  onScope,
  scope,
}: {
  counts: Record<Scope, number>;
  onScope: (scope: Scope | 'all') => void;
  scope: Scope | 'all';
}) {
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);

  const pills = [
    { count: total, label: 'All', value: 'all' as const },
    ...scopes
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

function Palette({
  drafted,
  onDone,
  onNewProject,
  onTry,
}: {
  drafted: boolean;
  onDone: () => void;
  onNewProject: () => void;
  onTry: (prompt: string) => void;
}) {
  const [model] = useChatModel();
  const [tryable] = useState(!drafted);

  const start = useStartChat({ inlineError: false });

  const [search, setSearch] = useState('');
  const [scope, setScope] = useState<Scope | 'all'>('all');
  const [selected, setSelected] = useState('');

  const query = useDeferredValue(search.trim());

  const { failed, groups, pending } = useResultGroups(query, onDone);

  const counts: Record<Scope, number> = {
    chats: groups.chats.length,
    files: groups.files.length,
    pages: groups.pages.length,
    projects: groups.projects.length,
    scheduled: groups.scheduled.length,
    settings: groups.settings.length,
  };

  const shown = scopes.filter(
    ({ id }) => counts[id] > 0 && (scope === 'all' || scope === id)
  );

  const sections = shown.map(({ id, label }) => {
    const rows =
      scope === 'all' && groups[id].length > PREVIEW + 1
        ? groups[id].slice(0, PREVIEW)
        : groups[id];

    return { hidden: groups[id].length - rows.length, id, label, rows };
  });

  const keys = [
    ...sections.flatMap(({ hidden, id, rows }) => [
      ...rows.map(({ key }) => key),
      ...(hidden > 0 ? [`more-${id}`] : []),
    ]),
    'ask',
  ];

  const current = keys.includes(selected) ? selected : (keys[0] ?? '');

  const visible: (Scope | 'all')[] = [
    'all',
    ...scopes.filter(({ id }) => counts[id] > 0).map(({ id }) => id),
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

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && event.metaKey) {
      event.preventDefault();
      ask();
    }

    if (event.key === 'Tab' && query) {
      event.preventDefault();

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
      onValueChange={setSelected}
      shouldFilter={false}
      value={query ? current : undefined}
    >
      <div className='flex h-12 items-center gap-3 px-4'>
        <Search aria-hidden='true' className='size-4 text-muted-foreground' />
        <CommandPrimitive.Input
          className='flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground'
          onValueChange={(value) => {
            setSearch(value);
            setScope('all');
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
        <p className='truncate px-5 pt-3 pb-1 text-sm text-muted-foreground'>
          Couldn’t search for “{query}”.
        </p>
      )}
      {unmatched && (
        <p className='truncate px-5 pt-3 pb-1 text-sm text-muted-foreground'>
          No matches for “{query}”.
        </p>
      )}
      <CommandList className='max-h-96 px-1.5 pb-1.5'>
        {!query && (
          <EmptyQuery
            onDone={onDone}
            onNewProject={onNewProject}
            onTry={tryable ? onTry : undefined}
          />
        )}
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

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ProjectEditing>();

  const [draft] = useDraft('new');
  const home = useLocation({ select: ({ pathname }) => pathname === '/' });
  const trying = useRef(false);

  const openSearch = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);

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

  useEffect(() => {
    const shortcuts: Record<string, () => void> = {
      Comma: () => {
        setOpen(false);
        void navigate({ to: '/settings' });
      },
      KeyK: () => setOpen((current) => !current),
      'shift+KeyO': () => {
        setOpen(false);
        void navigate({ to: '/' });
      },
    };

    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      const run =
        (event.metaKey || event.ctrlKey) &&
        shortcuts[`${event.shiftKey ? 'shift+' : ''}${event.code}`];

      if (run) {
        event.preventDefault();
        run();
      }
    };

    window.addEventListener('keydown', onKeyDown);

    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate]);

  const value = useMemo(() => ({ openSearch }), [openSearch]);

  return (
    <SearchContext.Provider value={value}>
      {children}
      <CommandDialog
        className='rounded-2xl! sm:max-w-xl'
        description='Search chats, projects, scheduled tasks, files, and settings'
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
          onNewProject={() => {
            close();
            setEditing({ kind: 'new' });
          }}
          onTry={onTry}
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
