import { framePage, framePolicy } from '@lab/app-kit/frame';
import { chartTheme, iconScript } from '@lab/app-kit/scripts';
import { EXTENSION_ANCESTORS } from '@lab/protocol/extension';
import { Hono } from 'hono';
import { fileURLToPath } from 'node:url';

import { env } from './env';

const frameLibraries = new Map([
  [
    'chart.js',
    async () =>
      `${await libraryFile('chart.js/dist/chart.umd.min.js').text()}\n${chartTheme}`,
  ],
  ['d3.js', () => libraryFile('d3/dist/d3.min.js').text()],
  ['icons.js', async () => iconScript],
]);

export const framePaths = new Set([
  '/frame',
  ...[...frameLibraries.keys()].map((name) => `/frame/vendor/${name}`),
]);

function libraryFile(path: string) {
  return Bun.file(
    fileURLToPath(new URL(`../node_modules/${path}`, import.meta.url))
  );
}

const frame = new Hono()
  .get('/vendor/:name', async (c) => {
    const library = frameLibraries.get(c.req.param('name'));

    if (!library) {
      return c.notFound();
    }

    return c.body(await library(), 200, {
      'cache-control': 'public, max-age=86400',
      'content-type': 'text/javascript; charset=utf-8',
      'cross-origin-resource-policy': 'cross-origin',
      'x-content-type-options': 'nosniff',
    });
  })
  .get('/', (c) => {
    const origin = new URL(env.LAB_ORIGIN).origin;

    return c.html(framePage, 200, {
      'cache-control': 'no-store',
      'connection-allowlist': `("${origin}/frame/vendor/*")`,
      'content-security-policy': framePolicy(origin, EXTENSION_ANCESTORS),
      'permissions-policy':
        'camera=(), microphone=(), geolocation=(), payment=(), usb=(), display-capture=(), clipboard-read=(), clipboard-write=()',
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
      'x-dns-prefetch-control': 'off',
    });
  });

export default frame;
