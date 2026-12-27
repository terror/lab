import { conversationTitle } from './chats';
import { ago, untilRun } from './time';

export const searchScopes = [
  { id: 'pages', label: 'Go to' },
  { id: 'chats', label: 'Chats' },
  { id: 'projects', label: 'Projects' },
  { id: 'apps', label: 'Apps' },
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'files', label: 'Files' },
  { id: 'actions', label: 'Actions' },
  { id: 'settings', label: 'Settings' },
] as const;

export type SearchScope = (typeof searchScopes)[number]['id'];

type Results<Snippet> = {
  apps: {
    artifactId: string;
    conversationId: number;
    title: string;
    updatedAt: string;
  }[];
  chats: {
    entryId: number | null;
    id: number;
    projectId: number | null;
    snippet: Snippet;
    title: string | null;
    updatedAt: string;
  }[];
  files: { createdAt: string; id: number; name: string }[];
  projects: { chats: number; id: number; name: string }[];
  schedules: {
    conversationId: number | null;
    description: string;
    enabled: boolean;
    id: number;
    nextRunAt: string | null;
    title: string;
  }[];
};

type AppTarget = { artifactId: string; conversationId: number; kind: 'app' };

export type ResultTarget =
  | AppTarget
  | { found?: { at: number; q: string }; id: number; kind: 'chat' }
  | { id: number; kind: 'file'; name: string }
  | { id: number; kind: 'project' }
  | { kind: 'scheduled' };

type ResultRow<Snippet, Target = ResultTarget> = {
  chip?: string;
  key: string;
  meta?: string;
  snippet?: Snippet;
  target: Target;
  title: string;
};

const PREVIEW = 3;

export function matches(text: string, query: string) {
  return query !== '' && text.toLowerCase().includes(query.toLowerCase());
}

export function matchesWords(phrases: readonly string[], query: string) {
  return (
    query !== '' &&
    phrases.some((phrase) => ` ${phrase}`.includes(` ${query.toLowerCase()}`))
  );
}

export function previewRows<T>(rows: T[], expanded: boolean) {
  const shown =
    !expanded && rows.length > PREVIEW + 1 ? rows.slice(0, PREVIEW) : rows;

  return { hidden: rows.length - shown.length, rows: shown };
}

export function resultRows<Snippet>(
  query: string,
  {
    projectNames,
    results,
  }: {
    projectNames: Map<number, string>;
    results: Results<Snippet> | undefined;
  }
): {
  apps: ResultRow<Snippet, AppTarget>[];
  chats: ResultRow<Snippet>[];
  files: ResultRow<Snippet>[];
  projects: ResultRow<Snippet>[];
  scheduled: ResultRow<Snippet>[];
} {
  return {
    apps: (results?.apps ?? []).map(
      ({ artifactId, conversationId, title, updatedAt }) => ({
        key: `app-${conversationId}-${artifactId}`,
        meta: ago(updatedAt),
        target: { artifactId, conversationId, kind: 'app' },
        title,
      })
    ),
    chats: (results?.chats ?? []).map(
      ({ entryId, id, projectId, snippet, title, updatedAt }) => ({
        chip: projectId === null ? undefined : projectNames.get(projectId),
        key: `chat-${id}`,
        meta: ago(updatedAt),
        snippet,
        target: {
          found: entryId === null ? undefined : { at: entryId, q: query },
          id,
          kind: 'chat',
        },
        title: conversationTitle(title),
      })
    ),
    files: (results?.files ?? []).map(({ createdAt, id, name }) => ({
      key: `file-${id}`,
      meta: ago(createdAt),
      target: { id, kind: 'file', name },
      title: name,
    })),
    projects: (results?.projects ?? []).map(({ chats, id, name }) => ({
      key: `project-${id}`,
      meta: `${chats} ${chats === 1 ? 'chat' : 'chats'}`,
      target: { id, kind: 'project' },
      title: name,
    })),
    scheduled: (results?.schedules ?? []).map(
      ({ conversationId, description, enabled, id, nextRunAt, title }) => ({
        key: `scheduled-${id}`,
        meta: enabled && nextRunAt ? untilRun(nextRunAt) : description,
        target:
          conversationId === null
            ? { kind: 'scheduled' }
            : { id: conversationId, kind: 'chat' },
        title,
      })
    ),
  };
}
