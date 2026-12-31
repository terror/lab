import { appSeed } from '@/lib/data/artifact-ids';
import { connectorsQueryOptions } from '@/lib/data/connectors';
import {
  conversationsQueryOptions,
  everything,
} from '@/lib/data/conversations';
import {
  type LibraryItem,
  libraryAppsQueryOptions,
  libraryQueryOptions,
  useDebounced,
} from '@/lib/data/library';
import { projectsQueryOptions } from '@/lib/data/projects';
import { useWorkspaceSearch } from '@/lib/data/search';
import { plural } from '@/lib/format';
import { ago } from '@/lib/time';
import { conversationTitle } from '@lab/protocol/chats';
import { ATTACHMENT_NAME_LENGTH } from '@lab/protocol/lengths';
import type { Pointer } from '@lab/protocol/schemas';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  AppWindow,
  File,
  Folder,
  type LucideIcon,
  MessageSquare,
  Plug,
} from 'lucide-react';

export const thingKinds = [
  { icon: File, id: 'files', label: 'Files' },
  { icon: MessageSquare, id: 'chats', label: 'Chats' },
  { icon: AppWindow, id: 'apps', label: 'Apps' },
  { icon: Folder, id: 'projects', label: 'Projects' },
  { icon: Plug, id: 'connectors', label: 'Connected' },
] as const;

export type ThingKind = (typeof thingKinds)[number]['id'];

export type Thing = {
  detail?: string;
  icon: LucideIcon | ReturnType<typeof appSeed>;
  id: string;
  name: string;
  target: LibraryItem | Pointer;
};

function nameOf(title: string) {
  return title
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, ATTACHMENT_NAME_LENGTH)
    .trim();
}

function unique(things: readonly Thing[]) {
  return [...new Map(things.map((thing) => [thing.id, thing])).values()];
}

function fileThing(item: LibraryItem): Thing {
  return {
    detail: ago(item.createdAt),
    icon: File,
    id: `file:${item.id}`,
    name: nameOf(item.name),
    target: item,
  };
}

function chatThing({ id, title }: { id: number; title: string | null }): Thing {
  const name = nameOf(conversationTitle(title));

  return {
    icon: MessageSquare,
    id: `chat:${id}`,
    name,
    target: { id, kind: 'chat', name, type: 'pointer' },
  };
}

export function useThings({
  chatId,
  enabled,
  filesOnly,
  query,
}: {
  chatId: number | undefined;
  enabled: boolean;
  filesOnly: boolean;
  query: string;
}) {
  const search = useDebounced(query.trim());

  const all = enabled && !filesOnly;

  const files = useInfiniteQuery({
    ...libraryQueryOptions(undefined, undefined),
    enabled,
  });

  const foundFiles = useInfiniteQuery({
    ...libraryQueryOptions(undefined, search),
    enabled: enabled && search !== '',
  });

  const chats = useInfiniteQuery({
    ...conversationsQueryOptions(everything, 'activity'),
    enabled: all,
  });

  const found = useWorkspaceSearch(all ? search : '');

  const apps = useQuery({ ...libraryAppsQueryOptions(''), enabled: all });

  const projects = useQuery({ ...projectsQueryOptions, enabled: all });

  const connectors = useQuery({ ...connectorsQueryOptions, enabled: all });

  const things: Record<ThingKind, Thing[]> = {
    apps: (apps.data?.apps ?? []).map(
      ({ artifactId, conversationId, title, updatedAt }) => {
        const name = nameOf(title);

        return {
          detail: ago(updatedAt),
          icon: appSeed(conversationId, artifactId),
          id: `app:${conversationId}:${artifactId}`,
          name,
          target: {
            chat: conversationId,
            id: artifactId,
            kind: 'app',
            name,
            type: 'pointer',
          },
        };
      }
    ),
    chats: unique(
      [
        ...(chats.data ?? []).filter(({ shared }) => !shared),
        ...(found.data?.chats ?? []).filter(({ readable }) => readable),
      ]
        .filter(({ id }) => id !== chatId)
        .map(chatThing)
    ),
    connectors: (connectors.data?.connectors ?? [])
      .filter(({ enabled: on, state }) => on && state.kind === 'connected')
      .map((connector) => {
        const name = nameOf(connector.name);

        return {
          detail: 'Look here first',
          icon: Plug,
          id: `connector:${connector.id}`,
          name,
          target: {
            id: connector.id,
            kind: 'connector',
            name,
            type: 'pointer',
          },
        };
      }),
    files: unique(
      [...(files.data ?? []), ...(foundFiles.data ?? [])].map(fileThing)
    ),
    projects: (projects.data?.projects ?? []).map((project) => {
      const name = nameOf(project.name);

      return {
        detail: plural(project.chats, 'chat'),
        icon: Folder,
        id: `project:${project.id}`,
        name,
        target: { id: project.id, kind: 'project', name, type: 'pointer' },
      };
    }),
  };

  return {
    pending:
      search !== query.trim() ||
      [files, foundFiles, chats, found, apps, projects, connectors].some(
        ({ isFetching }) => isFetching
      ),
    things,
  };
}
