import { type SavedMemory, changedAt } from '@/lib/data/memory';
import { previewRows } from '@/lib/data/search';
import { period } from '@/lib/time';
import { conversationTitle } from '@lab/protocol/chats';

export type MemoryView = 'all' | 'every' | 'projects' | 'tidied';

export type MemoryGroup = {
  all?: MemoryView;
  id: string;
  memories: SavedMemory[];
  title: string;
};

const EVERY_PREVIEW = 6;

const PROJECTS_PREVIEW = 4;

function wordsOf(query: string) {
  return query.toLowerCase().split(/\s+/).filter(Boolean);
}

export function searchMemories(
  memories: readonly SavedMemory[],
  query: string
) {
  const words = wordsOf(query);

  return memories.filter(({ chat, details, project, text }) => {
    const known = [
      text,
      details,
      project?.name,
      chat && conversationTitle(chat.title),
    ]
      .join('\n')
      .toLowerCase();

    return words.every((word) => known.includes(word));
  });
}

export function matchNote(
  { chat, details, project, text }: SavedMemory,
  query: string
) {
  const shown = [text, project?.name].join('\n').toLowerCase();

  const word = wordsOf(query).find((each) => !shown.includes(each));

  if (word === undefined) {
    return undefined;
  }

  const sentence = details
    ?.split(/(?<=[.!?])\s+|\n+/)
    .find((each) => each.toLowerCase().includes(word));

  return (
    sentence ?? (chat ? `From ${conversationTitle(chat.title)}` : undefined)
  );
}

function splitByProject(memories: readonly SavedMemory[]) {
  const every: SavedMemory[] = [];
  const projects = new Map<number, MemoryGroup>();

  for (const memory of memories) {
    const { project } = memory;

    if (!project) {
      every.push(memory);
      continue;
    }

    const group = projects.get(project.id);

    if (group) {
      group.memories.push(memory);
    } else {
      projects.set(project.id, {
        id: `project-${project.id}`,
        memories: [memory],
        title: project.name,
      });
    }
  }

  return { every, projects: [...projects.values()] };
}

export function groupMemories(
  memories: readonly SavedMemory[],
  {
    now = new Date(),
    view,
    whole,
  }: { now?: Date; view: MemoryView; whole: boolean }
): { groups: MemoryGroup[]; rest: MemoryGroup[] } {
  const { every, projects } = splitByProject(memories);

  if (view === 'projects') {
    return { groups: projects, rest: [] };
  }

  if (view === 'every') {
    const periods = Map.groupBy(every, (memory) =>
      period(changedAt(memory), now)
    );

    return {
      groups: [...periods].map(([title, group]) => ({
        id: title,
        memories: group,
        title,
      })),
      rest: [],
    };
  }

  const preview = (group: MemoryGroup, all: MemoryView, size?: number) => {
    const { hidden, rows } = previewRows(group.memories, whole, size);

    return { ...group, all: hidden > 0 ? all : undefined, memories: rows };
  };

  const shown = previewRows(projects, whole, PROJECTS_PREVIEW).rows;

  const groups = [
    preview(
      { id: 'every', memories: every, title: 'Every chat' },
      'every',
      EVERY_PREVIEW
    ),
    ...shown.map((group) => preview(group, 'projects')),
  ];

  return {
    groups: groups.filter((group) => group.memories.length > 0),
    rest: projects.slice(shown.length),
  };
}
