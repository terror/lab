import { expect, test } from 'bun:test';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { site } from './site';

test('a missing asset is not found instead of the app', async () => {
  const root = await mkdtemp(join(tmpdir(), 'lab-'));

  await writeFile(join(root, 'index.html'), 'foo');

  const response = await site(root).request('/assets/bar.js');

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

  const response = await site(root).request('/assets/foo.js', {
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
