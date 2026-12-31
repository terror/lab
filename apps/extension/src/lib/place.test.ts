import { expect, test } from 'bun:test';

import { placeFrom } from './place';

test('Lab can only name its own pages', () => {
  const server = 'https://foo.example';

  const places = [
    { dark: true, path: '/c/1?side=2' },
    { dark: true, path: '/connect?request=foo' },
    { dark: true, path: '//bar.example/c/1' },
    { dark: true, path: 'https://bar.example/' },
    { path: '/' },
  ].map((place) => placeFrom(place, server));

  expect(places).toEqual([
    { dark: true, path: '/c/1?side=2' },
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
});
