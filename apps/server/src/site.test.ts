import { expect, test } from 'bun:test';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { readPage, site } from './site';

test('a missing asset is not found instead of the app', async () => {
  const root = await mkdtemp(join(tmpdir(), 'lab-'));

  const response = await site(root, 'foo').request('/assets/bar.js');

  expect({
    cache: response.headers.get('cache-control'),
    status: response.status,
  }).toEqual({ cache: null, status: 404 });
});

test('files are sent compressed to browsers that can read them', async () => {
  const root = await mkdtemp(join(tmpdir(), 'lab-'));

  await mkdir(join(root, 'assets'));
  await writeFile(join(root, 'assets/foo.js'), 'bar');
  await writeFile(join(root, 'assets/foo.js.br'), 'baz');

  const response = await site(root, '').request('/assets/foo.js', {
    headers: { 'accept-encoding': 'gzip, br' },
  });

  expect({
    body: await response.text(),
    cache: response.headers.get('cache-control'),
    encoding: response.headers.get('content-encoding'),
    type: response.headers.get('content-type'),
  }).toEqual({
    body: 'baz',
    cache: 'public, max-age=31536000, immutable',
    encoding: 'br',
    type: 'text/javascript; charset=utf-8',
  });
});

test('every page says where to send errors', async () => {
  const root = await mkdtemp(join(tmpdir(), 'lab-'));

  await writeFile(join(root, 'index.html'), '<head>foo</head>');

  const pages = async (dsn?: string) => {
    const app = site(root, await readPage(root, dsn));

    return Promise.all(
      ['/', '/index.html', '/bar'].map(async (path) =>
        (await app.request(path)).text()
      )
    );
  };

  const told =
    '<head>foo<meta name="sentry-dsn" content="https://foo@bar.example/1" /></head>';

  expect([await pages(), await pages('https://foo@bar.example/1')]).toEqual([
    ['<head>foo</head>', '<head>foo</head>', '<head>foo</head>'],
    [told, told, told],
  ]);
});
