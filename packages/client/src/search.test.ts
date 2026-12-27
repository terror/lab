import { expect, test } from 'bun:test';

import { resultRows } from './search';

test('each kind of result becomes a row that says what it opens', () => {
  const at = new Date().toISOString();

  expect(
    resultRows('foo', {
      projectNames: new Map([[1, 'bar']]),
      results: {
        apps: [
          { artifactId: 'baz', conversationId: 2, title: 'foo', updatedAt: at },
        ],
        chats: [
          {
            entryId: 3,
            id: 4,
            projectId: 1,
            snippet: 'baz',
            title: null,
            updatedAt: at,
          },
        ],
        files: [{ createdAt: at, id: 5, name: 'foo' }],
        projects: [{ chats: 1, id: 1, name: 'bar' }],
        schedules: [
          {
            conversationId: null,
            description: 'bar',
            enabled: false,
            id: 6,
            nextRunAt: at,
            title: 'foo',
          },
          {
            conversationId: 4,
            description: 'bar',
            enabled: true,
            id: 7,
            nextRunAt: at,
            title: 'foo',
          },
        ],
      },
    })
  ).toEqual({
    apps: [
      {
        key: 'app-2-baz',
        meta: '1m',
        target: { artifactId: 'baz', conversationId: 2, kind: 'app' },
        title: 'foo',
      },
    ],
    chats: [
      {
        chip: 'bar',
        key: 'chat-4',
        meta: '1m',
        snippet: 'baz',
        target: { found: { at: 3, q: 'foo' }, id: 4, kind: 'chat' },
        title: 'Untitled chat',
      },
    ],
    files: [
      {
        key: 'file-5',
        meta: '1m',
        target: { id: 5, kind: 'file', name: 'foo' },
        title: 'foo',
      },
    ],
    projects: [
      {
        key: 'project-1',
        meta: '1 chat',
        target: { id: 1, kind: 'project' },
        title: 'bar',
      },
    ],
    scheduled: [
      {
        key: 'scheduled-6',
        meta: 'bar',
        target: { kind: 'scheduled' },
        title: 'foo',
      },
      {
        key: 'scheduled-7',
        meta: 'this minute',
        target: { id: 4, kind: 'chat' },
        title: 'foo',
      },
    ],
  });
});
