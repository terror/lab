import { appSeed } from '@/lib/data/artifact-ids';
import { useProjects } from '@/lib/data/projects';
import {
  type SearchResults,
  type SearchScope,
  type Segment,
  matches,
  useWorkspaceSearch,
} from '@/lib/data/search';
import {
  type SettingsSection,
  settingMatches,
  settingsIcons,
  settingsLabels,
  useSettingsSections,
} from '@/lib/data/settings';
import { useShortcutKeys } from '@/lib/data/shortcuts';
import { plural } from '@/lib/format';
import { useOpenSettings } from '@/lib/location';
import { type PagePath, pages } from '@/lib/pages';
import { ago, untilRun } from '@/lib/time';
import { conversationTitle } from '@lab/protocol/chats';
import type { ShortcutCommand } from '@lab/protocol/preferences';
import { useNavigate } from '@tanstack/react-router';
import {
  Clock,
  File,
  Folder,
  type LucideIcon,
  MessageSquare,
  Settings,
  Trash2,
} from 'lucide-react';
import { useMemo } from 'react';

type Destination = {
  icon: LucideIcon;
  key: string;
  section?: SettingsSection;
  shortcut?: ShortcutCommand;
  title: string;
  to: PagePath | '/settings';
};

export const destinations: Destination[] = [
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
    shortcut: 'settings',
    title: 'Settings',
    to: '/settings',
  },
];

export type Row = {
  chip?: string;
  icon: LucideIcon | ReturnType<typeof appSeed>;
  key: string;
  keys?: string[];
  meta?: string;
  onSelect: () => void;
  snippet?: Segment[] | null;
  title: string;
  verb?: string;
};

export function useGo(onDone: () => void) {
  const navigate = useNavigate();
  const openSettings = useOpenSettings();

  return useMemo(
    () => ({
      app: (conversationId: number, artifactId: string) => {
        onDone();
        void navigate({
          params: { artifactId, conversationId },
          to: '/apps/$conversationId/$artifactId',
        });
      },
      chat: (id: number, found?: { at: number; q: string }) => {
        onDone();
        void navigate({
          params: { id },
          search: found,
          state: found && { visit: Date.now() },
          to: '/c/$id',
        });
      },
      file: (item: number, q: string) => {
        onDone();
        void navigate({ search: { item, q }, to: '/library' });
      },
      project: (id: number) => {
        onDone();
        void navigate({
          params: { projectId: id },
          to: '/projects/$projectId',
        });
      },
      route: (to: PagePath) => {
        onDone();
        void navigate({ to });
      },
      settings: (section?: SettingsSection) => {
        onDone();
        openSettings(section);
      },
    }),
    [navigate, onDone, openSettings]
  );
}

export function destinationRow(
  { icon, key, section, shortcut, title, to }: Destination,
  go: ReturnType<typeof useGo>,
  shortcutKeys: ReturnType<typeof useShortcutKeys>
): Row {
  return {
    icon,
    key: `go-${key}`,
    keys: shortcut && shortcutKeys[shortcut],
    onSelect: () => (to === '/settings' ? go.settings(section) : go.route(to)),
    title,
  };
}

export function useProjectNames() {
  const projects = useProjects();

  return useMemo(
    () =>
      new Map(
        (projects.data?.projects ?? []).map(({ id, name }) => [id, name])
      ),
    [projects.data]
  );
}

export function resultRows(
  query: string,
  {
    go,
    projectNames,
    results,
  }: {
    go: ReturnType<typeof useGo>;
    projectNames: Map<number, string>;
    results: SearchResults | undefined;
  }
): Record<'apps' | 'chats' | 'files' | 'projects' | 'scheduled', Row[]> {
  return {
    apps: (results?.apps ?? []).map(
      ({ artifactId, conversationId, title, updatedAt }) => ({
        icon: appSeed(conversationId, artifactId),
        key: `app-${conversationId}-${artifactId}`,
        meta: ago(updatedAt),
        onSelect: () => go.app(conversationId, artifactId),
        title,
      })
    ),
    chats: (results?.chats ?? []).map(
      ({ entryId, id, projectId, snippet, title, updatedAt }) => ({
        chip: projectId === null ? undefined : projectNames.get(projectId),
        icon: MessageSquare,
        key: `chat-${id}`,
        meta: ago(updatedAt),
        onSelect: () =>
          go.chat(id, entryId === null ? undefined : { at: entryId, q: query }),
        snippet,
        title: conversationTitle(title),
      })
    ),
    files: (results?.files ?? []).map(({ createdAt, id, name }) => ({
      icon: File,
      key: `file-${id}`,
      meta: ago(createdAt),
      onSelect: () => go.file(id, name),
      title: name,
    })),
    projects: (results?.projects ?? []).map(({ chats, id, name }) => ({
      icon: Folder,
      key: `project-${id}`,
      meta: plural(chats, 'chat'),
      onSelect: () => go.project(id),
      title: name,
    })),
    scheduled: (results?.schedules ?? []).map(
      ({ conversationId, description, enabled, id, nextRunAt, title }) => ({
        icon: Clock,
        key: `scheduled-${id}`,
        meta: enabled && nextRunAt ? untilRun(nextRunAt) : description,
        onSelect: () =>
          conversationId === null
            ? go.route('/scheduled')
            : go.chat(conversationId),
        title,
      })
    ),
  };
}

const instantScopes = new Set<SearchScope>(['pages', 'settings']);

export function useResultGroups(query: string, onDone: () => void) {
  const results = useWorkspaceSearch(query);
  const projectNames = useProjectNames();
  const go = useGo(onDone);
  const sections = useSettingsSections();
  const shortcutKeys = useShortcutKeys();

  const data = query ? results.data : undefined;

  const groups = useMemo<Record<Exclude<SearchScope, 'actions'>, Row[]>>(
    () => ({
      ...resultRows(query, { go, projectNames, results: data }),
      pages: destinations
        .filter(
          ({ section, title }) =>
            matches(title, query) ||
            (section !== undefined && settingMatches(section, query))
        )
        .map((destination) => destinationRow(destination, go, shortcutKeys)),
      settings: sections
        .filter(
          (id) =>
            !destinations.some(({ section }) => section === id) &&
            settingMatches(id, query)
        )
        .map((id) => ({
          icon: settingsIcons[id],
          key: `settings-${id}`,
          meta: 'Settings',
          onSelect: () => go.settings(id),
          title: settingsLabels[id],
        })),
    }),
    [data, go, projectNames, query, sections, shortcutKeys]
  );

  const pending = results.isPending || results.isPlaceholderData;

  return {
    failed: results.isError,
    groups,
    outdated: (id: SearchScope) => pending && !instantScopes.has(id),
    pending,
    retry: () => results.refetch(),
  };
}
