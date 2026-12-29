import { useCapabilities } from '@/lib/data/capabilities';
import {
  useLatestChats,
  usePinnedConversations,
} from '@/lib/data/conversations';
import { loadedItems } from '@/lib/data/paged-list';
import { useProjects } from '@/lib/data/projects';
import {
  destinationRow,
  destinations,
  type Row,
  useGo,
  useProjectNames,
} from '@/lib/data/search-results';
import { useShortcutKeys } from '@/lib/data/shortcuts';
import { conversationTitle } from '@lab/protocol/chats';
import { Folder, MessageSquare, Pin } from 'lucide-react';

const RECENT = 5;

const PINNED = 2;

const PROJECTS = 5;

const TRIES = 2;

export function useIdleGroups({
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

  const pinnedChats = loadedItems(pinned).slice(0, PINNED);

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
