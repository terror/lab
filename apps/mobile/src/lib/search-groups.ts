import {
  type ResultTarget,
  type SearchScope,
  matches,
  resultRows,
} from '@lab/client/search';
import {
  type SettingsSection,
  settingMatches,
  settingsLabels,
  visibleSections,
} from '@lab/client/settings';
import { assertNever } from '@lab/protocol/assert';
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

function targetHref(target: ResultTarget) {
  switch (target.kind) {
    case 'app':
      return `/apps/${target.conversationId}/${target.artifactId}`;
    case 'chat':
      return target.found
        ? `/c/${target.id}?at=${target.found.at}&q=${encodeURIComponent(target.found.q)}`
        : `/c/${target.id}`;
    case 'file':
      return `/library?item=${target.id}&q=${encodeURIComponent(target.name)}`;
    case 'project':
      return `/projects/${target.id}`;
    case 'scheduled':
      return '/scheduled';
    default:
      return assertNever(target);
  }
}

function linked({
  target,
  ...row
}: Omit<Result, 'href'> & { target: ResultTarget }): Result {
  return { ...row, href: targetHref(target) };
}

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
  const rows = resultRows(query, { projectNames, results });

  return {
    actions: [],
    apps: rows.apps.map(linked),
    chats: rows.chats.map(linked),
    files: rows.files.map(linked),
    pages: destinations
      .filter(
        ({ label, section }) =>
          matches(label, query) ||
          (section !== undefined && settingMatches(section, query))
      )
      .map(({ href, label }) => ({ href, key: href, title: label })),
    projects: rows.projects.map(linked),
    scheduled: rows.scheduled.map(linked),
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
