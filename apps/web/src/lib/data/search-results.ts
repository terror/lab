import { useOpenSettings } from '@/lib/location';
import { type PagePath, pages } from '@/lib/pages';
import { conversationTitle } from '@lab/client/chats';
import { type SearchScope, matches } from '@lab/client/search';
import {
  type SettingsSection,
  settingMatches,
  settingsLabels,
} from '@lab/client/settings';
import { ago, untilRun } from '@lab/client/time';
import type { ShortcutCommand } from '@lab/server/schemas';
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

import { appSeed } from './artifacts';
import { useProjects } from './projects';
import { type Segment, useWorkspaceSearch } from './search';
import { settingsIcons, useSettingsSections } from './settings';
import { useShortcutKeys } from './shortcuts';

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
          params: { projectId: String(id) },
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
      apps: (data?.apps ?? []).map(
        ({ artifactId, conversationId, title, updatedAt }) => ({
          icon: appSeed(conversationId, artifactId),
          key: `app-${conversationId}-${artifactId}`,
          meta: ago(updatedAt),
          onSelect: () => go.app(conversationId, artifactId),
          title,
        })
      ),
      chats: (data?.chats ?? []).map((chat) => ({
        chip:
          chat.projectId === null
            ? undefined
            : projectNames.get(chat.projectId),
        icon: MessageSquare,
        key: `chat-${chat.id}`,
        meta: ago(chat.updatedAt),
        onSelect: () =>
          go.chat(
            chat.id,
            chat.entryId === null ? undefined : { at: chat.entryId, q: query }
          ),
        snippet: chat.snippet,
        title: conversationTitle(chat.title),
      })),
      files: (data?.files ?? []).map((file) => ({
        icon: File,
        key: `file-${file.id}`,
        meta: ago(file.createdAt),
        onSelect: () => go.file(file.id, file.name),
        title: file.name,
      })),
      pages: destinations
        .filter(
          ({ section, title }) =>
            matches(title, query) ||
            (section !== undefined && settingMatches(section, query))
        )
        .map((destination) => destinationRow(destination, go, shortcutKeys)),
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
