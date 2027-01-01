import { expect, test } from 'bun:test';

import { googleExport, withoutPictures } from './google';

test('Google files are read through their exports', () => {
  const google = 'https://docs.google.com';

  const exports = [
    '/document/d/foo/edit?tab=t.0',
    '/document/u/1/d/foo/edit',
    '/spreadsheets/d/foo/edit?gid=1#gid=2',
    '/spreadsheets/d/foo/edit?gid=1',
    '/presentation/d/foo/edit#slide=id.p',
    '/document/d/e/foo/pub',
    '/document/u/0/',
  ].map((path) => googleExport(`${google}${path}`)?.url);

  expect([
    ...exports,
    googleExport('https://foo.example/document/d/foo/edit'),
  ]).toEqual([
    `${google}/document/d/foo/export?format=md`,
    `${google}/document/u/1/d/foo/export?format=md`,
    `${google}/spreadsheets/d/foo/export?format=csv&gid=2`,
    `${google}/spreadsheets/d/foo/export?format=csv&gid=1`,
    `${google}/presentation/d/foo/export/pdf`,
    undefined,
    undefined,
    undefined,
  ]);
});

test('pictures in a document are left out of its text', () => {
  expect(
    withoutPictures(
      'foo ![][image1]\n\nbar\n\n[image1]: <data:image/png;base64,baz>\n'
    )
  ).toBe('foo \n\nbar');
});
