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
    pages: ['/scheduled', '/settings', '/settings?section=trash'],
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
