import { expect, test } from 'bun:test';

import { searchGroups } from './search-groups';

test('results open the page they came from', () => {
  const updatedAt = new Date().toISOString();

  const { chats, pages, scheduled, settings } = searchGroups('s', {
    admin: false,
    projectNames: new Map([[2, 'foo']]),
    results: {
      apps: [],
      chats: [{ id: 1, projectId: 2, snippet: null, title: null, updatedAt }],
      files: [],
      projects: [],
      schedules: [],
    },
  });

  expect({
    chats,
    pages: pages.map(({ href }) => href),
    scheduled,
    settings: settings.map(({ href }) => href),
  }).toEqual({
    chats: [
      {
        chip: 'foo',
        href: '/c/1',
        key: 'chat-1',
        meta: '1m',
        snippet: null,
        title: 'Untitled chat',
      },
    ],
    pages: ['/scheduled', '/projects', '/settings', '/settings?section=trash'],
    scheduled: [],
    settings: [
      '/settings?section=appearance',
      '/settings?section=notifications',
      '/settings?section=computer',
      '/settings?section=connectors',
      '/settings?section=skills',
      '/settings?section=usage',
    ],
  });
});

test('files and other words for a page open the right place', () => {
  const { files, pages } = searchGroups('restore', {
    admin: false,
    projectNames: new Map(),
    results: {
      apps: [],
      chats: [],
      files: [
        {
          createdAt: new Date().toISOString(),
          id: 1,
          kind: 'file',
          name: 'foo & bar',
          size: 1,
        },
      ],
      projects: [],
      schedules: [],
    },
  });

  expect([...files, ...pages].map(({ href }) => href)).toEqual([
    '/library?item=1&q=foo%20%26%20bar',
    '/settings?section=trash',
  ]);
});
