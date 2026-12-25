import { conversationTitle } from '@lab/client/chats';
import { type SearchScope, matches } from '@lab/client/search';
import {
  type SettingsSection,
  settingMatches,
  settingsLabels,
  visibleSections,
} from '@lab/client/settings';
import { ago, untilRun } from '@lab/client/time';
import type { InferResponseType } from 'hono/client';

import type { client } from './client';
import { pages } from './pages';

type SearchResults = InferResponseType<typeof client.search.$get, 200>;

export type Result = {
  chip?: string;
  href: string;
  key: string;
  meta?: string;
  snippet?: SearchResults['chats'][number]['snippet'];
  title: string;
};

type Destination = { href: string; label: string; section?: SettingsSection };

const destinations: Destination[] = [
  ...pages,
  { href: '/settings', label: 'Settings' },
  {
    href: '/settings?section=trash',
    label: settingsLabels.trash,
    section: 'trash',
  },
];

export function searchGroups(
  query: string,
  {
    admin,
    projectNames,
    results,
  }: {
    admin: boolean;
    projectNames: Map<number, string>;
    results: SearchResults | undefined;
  }
): Record<SearchScope, Result[]> {
  return {
    actions: [],
    apps: (results?.apps ?? []).map(
      ({ artifactId, conversationId, title, updatedAt }) => ({
        href: `/apps/${conversationId}/${artifactId}`,
        key: `app-${conversationId}-${artifactId}`,
        meta: ago(updatedAt),
        title,
      })
    ),
    chats: (results?.chats ?? []).map(
      ({ entryId, id, projectId, snippet, title, updatedAt }) => ({
        chip: projectId === null ? undefined : projectNames.get(projectId),
        href:
          entryId === null
            ? `/c/${id}`
            : `/c/${id}?at=${entryId}&q=${encodeURIComponent(query)}`,
        key: `chat-${id}`,
        meta: ago(updatedAt),
        snippet,
        title: conversationTitle(title),
      })
    ),
    files: (results?.files ?? []).map(({ createdAt, id, name }) => ({
      href: `/library?item=${id}&q=${encodeURIComponent(name)}`,
      key: `file-${id}`,
      meta: ago(createdAt),
      title: name,
    })),
    pages: destinations
      .filter(
        ({ label, section }) =>
          matches(label, query) ||
          (section !== undefined && settingMatches(section, query))
      )
      .map(({ href, label }) => ({ href, key: href, title: label })),
    projects: (results?.projects ?? []).map(({ chats, id, name }) => ({
      href: `/projects/${id}`,
      key: `project-${id}`,
      meta: `${chats} ${chats === 1 ? 'chat' : 'chats'}`,
      title: name,
    })),
    scheduled: (results?.schedules ?? []).map(
      ({ conversationId, description, enabled, id, nextRunAt, title }) => ({
        href: conversationId === null ? '/scheduled' : `/c/${conversationId}`,
        key: `scheduled-${id}`,
        meta: enabled && nextRunAt ? untilRun(nextRunAt) : description,
        title,
      })
    ),
    settings: visibleSections({ admin, phone: true })
      .filter((id) => id !== 'trash' && settingMatches(id, query))
      .map((id) => ({
        href: `/settings?section=${id}`,
        key: `settings-${id}`,
        meta: 'Settings',
        title: settingsLabels[id],
      })),
  };
}
