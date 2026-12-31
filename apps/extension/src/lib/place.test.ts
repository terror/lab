import { expect, test } from 'bun:test';

import { placeFrom } from './place';

test('Lab can only name its own pages', () => {
  const server = 'https://foo.example';

  const places = [
    { dark: true, path: '/c/1?side=2', signedIn: true },
    { dark: true, path: '/connect?request=foo', signedIn: true },
    { dark: true, path: '//bar.example/c/1', signedIn: true },
    { dark: true, path: 'https://bar.example/', signedIn: true },
    { path: '/' },
  ].map((place) => placeFrom(place, server));

  expect(places).toEqual([
    { dark: true, path: '/c/1?side=2', signedIn: true },
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
});
