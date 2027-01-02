import { expect, spyOn, test } from 'bun:test';

import { pictureSite, servePictures } from '../../test/pictures';
import { readPage } from './page-reader';

function html(body: string, type = 'text/html') {
  return () => new Response(body, { headers: { 'content-type': type } });
}

const article = `<html><head><title>Foo</title></head><body>
<nav><a href="/baz">baz</a></nav>
<article><h1>Foo</h1><p>${'bar '.repeat(60)}<a href="/bob">bob</a>.</p>
<img alt="foo" src="/foo.png" width="600" height="400"></article>
<script type="application/ld+json">{}</script></body></html>`;

const pages: Record<string, () => Response> = {
  '/bare': html('<article><a href="/foo"><img src="/foo.png"></a></article>'),
  '/empty': html('<div id="foo"></div><script>bar()</script>'),
  '/foo': html(article),
  '/framed': html(`<html><head><title>Foo</title></head><body><main><p>bar</p>
<iframe title="foo"></iframe><iframe aria-label="baz"></iframe><object></object>
<iframe height="0"></iframe><iframe style="display: none"></iframe>
<iframe src="/qux" title="qux"></iframe>
</main><script src="/bob.js"></script></body></html>`),
  '/inside': () => Response.redirect('http://127.0.0.1/foo'),
  '/json': html('{"foo":"bar"}', 'application/json'),
  '/latin': () =>
    new Response(new Uint8Array([0xe9]), {
      headers: { 'content-type': 'text/plain; charset=iso-8859-1' },
    }),
  '/moved': () => Response.redirect('/foo'),
  '/pdf': html('foo', 'application/pdf'),
  '/slow': html('<div>'.repeat(2_000)),
};

function read(path: string, options = {}) {
  return readPage(
    { url: `${pictureSite}${path}`, ...options },
    undefined
  ).catch((error: Error) => error.message);
}

test('a page that takes too long to parse is given up on', async () => {
  servePictures((path) => pages[path]!());

  const timeout = AbortSignal.timeout(1_000);

  spyOn(AbortSignal, 'timeout').mockReturnValue(timeout);

  expect(await read('/slow')).toEqual(
    `Unable to read ${pictureSite}/slow. It took too long.`
  );
});

test('pages are read as text without a service', async () => {
  servePictures(
    (path) => pages[path]?.() ?? new Response(null, { status: 404 })
  );

  const bar = 'bar '.repeat(60);

  const page = {
    frames: [],
    images: [],
    scripted: false,
    title: 'Foo',
    url: `${pictureSite}/foo`,
  };

  expect({
    bare: await read('/bare'),
    empty: await read('/empty'),
    framed: await read('/framed'),
    full: await read('/foo', { images: true, links: true }),
    inside: await read('/inside'),
    json: await read('/json'),
    latin: await read('/latin'),
    missing: await read('/bar'),
    moved: await read('/moved'),
    pdf: await read('/pdf'),
  }).toEqual({
    bare: `Unable to read ${pictureSite}/bare. It has no text without running its scripts.`,
    empty: `Unable to read ${pictureSite}/empty. It has no text without running its scripts.`,
    framed: {
      ...page,
      frames: ['foo', 'baz', ''],
      scripted: true,
      text: `bar\n\n<iframe src="${pictureSite}/qux" title="qux"></iframe>`,
      url: `${pictureSite}/framed`,
    },
    full: {
      ...page,
      images: [{ alt: 'foo', url: `${pictureSite}/foo.png` }],
      text: `${bar}[bob](${pictureSite}/bob).`,
    },
    inside: 'Lab can only reach public internet addresses',
    json: {
      images: [],
      text: '{"foo":"bar"}',
      title: `${pictureSite}/json`,
      url: `${pictureSite}/json`,
    },
    latin: {
      images: [],
      text: 'é',
      title: `${pictureSite}/latin`,
      url: `${pictureSite}/latin`,
    },
    missing: `Unable to load ${pictureSite}/bar (404).`,
    moved: { ...page, text: `${bar}bob.` },
    pdf: `Unable to read ${pictureSite}/pdf, because it is not a web page.`,
  });
});
