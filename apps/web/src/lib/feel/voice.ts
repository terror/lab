import type { Pose } from '@/components/ui/empty-state';

import { hash } from './seed';

const greetings = [
  'What are we working on?',
  'What would you like to make?',
  'What should we tackle next?',
  'What would you like to explore?',
  'Where should we start?',
  'What can I help with?',
] as const;

export function greetingFor(seed: string) {
  return greetings[hash(`greeting:${seed}`) % greetings.length] ?? greetings[0];
}

type Copy = { description: string; title: string };

const empties = {
  changes: {
    description: 'Try fewer words.',
    pose: 'puzzled',
    title: 'No matches',
  },
  library: {
    description: 'Apps, images, and files from your chats collect here.',
    pose: 'default',
    title: 'Empty shelves',
  },
  matches: {
    description: 'Try fewer words or another filter.',
    pose: 'puzzled',
    title: 'No matches',
  },
  memory: {
    description:
      'Tell Lab something worth keeping in any chat, or add a memory here.',
    pose: 'default',
    title: 'An empty jar',
  },
  project: {
    description: 'Start a chat above and it lands here.',
    pose: 'stretching',
    title: 'A fresh project',
  },
  projectFiles: {
    description:
      'Lab reads the files you add here in every chat in the project.',
    pose: 'default',
    title: 'No files yet',
  },
  projectMemories: {
    description: 'Lab adds these as you chat in the project.',
    pose: 'default',
    title: 'No memories yet',
  },
  projects: {
    description:
      'A project keeps related chats together, with instructions, files, and memories they all share.',
    pose: 'default',
    title: 'A clear bench',
  },
  sources: {
    description:
      'Ask Lab to show something live in this app, such as a price or a score.',
    pose: 'default',
    title: 'No live data yet',
  },
  tasks: {
    description: 'Describe a task above and Lab will run it on schedule.',
    pose: 'asleep',
    title: 'Nothing on the clock',
  },
  trash: {
    description:
      'Chats and projects you delete wait here until you restore them or delete them for good.',
    pose: 'drained',
    title: 'Nothing to throw out',
  },
} satisfies Record<string, Copy & { pose: Pose }>;

export type EmptyView = keyof typeof empties;

export function emptyCopy(view: EmptyView): Copy & { pose: Pose } {
  return empties[view];
}
