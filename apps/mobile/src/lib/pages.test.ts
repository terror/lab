import { expect, test } from 'bun:test';

import { leavesLab, pages, screenPath, sharePath } from './pages';

test('home lists the same pages as the web', () => {
  expect(pages).toEqual([
    { href: '/scheduled', label: 'Scheduled' },
    { href: '/library', label: 'Library' },
    { href: '/projects', label: 'Projects' },
  ]);
});

test('links to other sites open in the browser', () => {
  const lab = 'https://foo.test';

  function leaves(
    from: string,
    url: string,
    navigationType: 'click' | 'other',
    expected: boolean
  ) {
    expect(
      leavesLab({ isTopFrame: true, navigationType, url }, from, lab)
    ).toBe(expected);
  }

  leaves(`${lab}/c/1`, 'https://bar.test', 'click', true);
  leaves(`${lab}/c/1`, `${lab}/c/2`, 'click', false);
  leaves(`${lab}/settings`, 'https://bar.test', 'other', false);
  leaves('https://bar.test', 'https://baz.test', 'click', false);
});

test('a new chat has a screen of its own', () => {
  expect(['/', '/?people=foo', '/c/1'].map(screenPath)).toEqual([
    '/new',
    '/new?people=foo',
    '/c/1',
  ]);
});

test('something shared opens a new chat', () => {
  expect([
    sharePath('foo://expo-sharing', false, 1),
    sharePath('foo://expo-sharing', true, 1),
    sharePath('foo://bar', false, 1),
    sharePath('/bar', false, 1),
  ]).toEqual(['/new?shared=1', '/', 'foo://bar', '/bar']);
});
