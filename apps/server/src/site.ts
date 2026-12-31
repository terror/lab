import { serveStatic } from '@hono/bun';
import { type Context, Hono } from 'hono';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function readPage(root: string, dsn?: string) {
  const html = await readFile(join(root, 'index.html'), 'utf8').catch(() => '');

  return dsn
    ? html.replace(
        '</head>',
        () => `<meta name="sentry-dsn" content="${new URL(dsn).href}" /></head>`
      )
    : html;
}

export function site(root: string, html: string) {
  const page = (c: Context) => (html ? c.html(html) : c.notFound());

  return new Hono()
    .use('/assets/*', async (c, next) => {
      await next();

      if (c.res.ok) {
        c.header('cache-control', 'public, max-age=31536000, immutable');
      }
    })
    .get('*', (c, next) =>
      ['/', '/index.html'].includes(c.req.path) ? page(c) : next()
    )
    .get('*', serveStatic({ precompressed: true, root }))
    .get('/assets/*', (c) => c.notFound())
    .get('*', page);
}
