import { appSeed } from '@/lib/data/artifact-ids';
import type { ListedChat } from '@/lib/data/conversations';
import { Clock, File as FileIcon, Folder, MessageSquare } from 'lucide-react';
import { expect, test } from 'vitest';

import { resultRows } from './search-results';

function chatId(id: number) {
  return id as ListedChat['id'];
}

test('each kind of result becomes a row that opens it', () => {
  const at = new Date().toISOString();

  const opened: unknown[] = [];

  const opens =
    (kind: string) =>
    (...target: unknown[]) => {
      opened.push([kind, ...target]);
    };

  const task = {
    agent: null,
    computer: null,
    cron: 'foo',
    description: 'bar',
    lastError: null,
    lastRunAt: null,
    nextRunAt: at,
    prompt: 'foo',
    quiet: false,
    timezone: 'UTC',
    title: 'foo',
  };

  const rows = resultRows('foo', {
    go: {
      app: opens('app'),
      chat: opens('chat'),
      file: opens('file'),
      project: opens('project'),
      route: opens('route'),
      settings: opens('settings'),
    },
    projectNames: new Map([[1, 'bar']]),
    results: {
      apps: [
        {
          artifactId: 'baz',
          chat: true,
          conversationId: chatId(2),
          from: null,
          guest: false,
          title: 'foo',
          updatedAt: at,
        },
      ],
      chats: [
        {
          entryId: 3,
          id: 4,
          projectId: 1,
          readable: true,
          snippet: [{ match: true, text: 'baz' }],
          title: null,
          updatedAt: at,
        },
      ],
      files: [{ createdAt: at, id: 5, kind: 'file', name: 'foo', size: 1 }],
      projects: [{ chats: 1, id: 1, name: 'bar' }],
      schedules: [
        { ...task, conversationId: null, enabled: false, id: 6 },
        { ...task, conversationId: 4, enabled: true, id: 7 },
      ],
    },
  });

  for (const { onSelect } of Object.values(rows).flat()) {
    onSelect();
  }

  const onSelect = expect.any(Function);

  expect({ opened, rows }).toEqual({
    opened: [
      ['app', 2, 'baz'],
      ['chat', 4, { at: 3, q: 'foo' }],
      ['file', 5, 'foo'],
      ['project', 1],
      ['route', '/scheduled'],
      ['chat', 4],
    ],
    rows: {
      apps: [
        {
          icon: appSeed(2, 'baz'),
          key: 'app-2-baz',
          meta: '1m',
          onSelect,
          title: 'foo',
        },
      ],
      chats: [
        {
          chip: 'bar',
          icon: MessageSquare,
          key: 'chat-4',
          meta: '1m',
          onSelect,
          snippet: [{ match: true, text: 'baz' }],
          title: 'Untitled chat',
        },
      ],
      files: [
        { icon: FileIcon, key: 'file-5', meta: '1m', onSelect, title: 'foo' },
      ],
      projects: [
        {
          icon: Folder,
          key: 'project-1',
          meta: '1 chat',
          onSelect,
          title: 'bar',
        },
      ],
      scheduled: [
        {
          icon: Clock,
          key: 'scheduled-6',
          meta: 'bar',
          onSelect,
          title: 'foo',
        },
        {
          icon: Clock,
          key: 'scheduled-7',
          meta: 'this minute',
          onSelect,
          title: 'foo',
        },
      ],
    },
  });
});
