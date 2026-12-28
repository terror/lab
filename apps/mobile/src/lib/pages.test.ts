import { expect, test } from 'bun:test';

import { leavesLab, linkOpener, screenPath, sharePath } from './pages';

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

test('links open in the browser or the system', () => {
  expect(
    ['https://foo.test', 'mailto:foo@bar.test', 'tel:+1', 'foo://bar'].map(
      linkOpener
    )
  ).toEqual(['browser', 'system', 'system', undefined]);
});

test('map links open in the maps app', () => {
  expect(
    [
      'https://maps.apple.com/place?name=foo',
      'https://www.google.com/maps/search/?api=1&query=foo',
      'https://waze.com/ul?ll=1,2',
      'https://www.google.com/search?q=foo',
      'https://waze.com/foo',
    ].map(linkOpener)
  ).toEqual(['system', 'system', 'system', 'browser', 'browser']);
});
