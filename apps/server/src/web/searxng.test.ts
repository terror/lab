import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { expect, onTestFinished, test } from 'bun:test';

import { signInAdmin } from '../../test/auth';
import { call, chat, toolOutputs } from '../../test/client';
import { script, toolCall } from '../../test/models';

const ready = () => Response.json({ error: 'No query' }, { status: 400 });

function serve(respond: (search: URLSearchParams) => Response) {
  const server = Bun.serve({
    fetch: (request) => {
      const { searchParams } = new URL(request.url);

      return searchParams.has('q') ? respond(searchParams) : ready();
    },
    hostname: '127.0.0.1',
    port: 0,
  });

  onTestFinished(() => server.stop(true));

  return server.url.origin;
}

function connect(headers: Headers, address: string) {
  onTestFinished(async () => {
    await call(headers, 'DELETE', '/providers/searxng');
  });

  return call(headers, 'PUT', '/providers/searxng', {
    method: 'api_key',
    settings: { address },
  });
}

test('searches go to a connected SearXNG', async () => {
  const headers = await signInAdmin();

  const searches: Record<string, string>[] = [];

  const address = serve((search) => {
    searches.push(Object.fromEntries(search));

    return Response.json(
      search.get('q') === 'bob'
        ? { results: [], unresponsive_engines: [['foo', 'CAPTCHA']] }
        : {
            results: [
              {
                content: 'bar',
                title: 'Foo',
                url: 'https://www.foo.example/a',
              },
              { content: 'bar', title: 'Foo', url: 'https://bar.example/a' },
              { content: 'bar', title: 'Foo', url: 'http:///url?foo' },
              { title: '', url: 'https://baz.foo.example/b' },
            ],
          }
    );
  });

  const connected = await connect(headers, `${address}/`);

  script(
    toolCall('web_search', { limit: 2, query: '!!g foo :bar' }),
    toolCall('web_search', {
      domains: ['https://foo.example/', 'baz.example'],
      query: 'foo',
      recency: 'week',
    }),
    toolCall('web_search', { query: 'bob' }),
    fauxAssistantMessage('bar')
  );

  const id = await chat(headers, { content: 'foo' });

  expect({
    connected,
    outputs: await toolOutputs(headers, id),
    searches,
  }).toEqual({
    connected: { body: null, status: 204 },
    outputs: [
      '[1] Foo\nhttps://www.foo.example/a\nbar\n\n[2] Foo\nhttps://bar.example/a\nbar',
      '[1] Foo\nhttps://www.foo.example/a\nbar\n\n[2] https://baz.foo.example/b\nhttps://baz.foo.example/b\n',
      'Web search failed, because the search engines SearXNG uses didn’t answer (foo: CAPTCHA). It may work again in a few minutes.',
    ],
    searches: [
      { format: 'json', q: 'g foo bar' },
      {
        format: 'json',
        q: 'foo (site:foo.example OR site:baz.example)',
        time_range: 'week',
      },
      { format: 'json', q: 'bob' },
    ],
  });
});

test('a SearXNG that can’t be used is not connected', async () => {
  const headers = await signInAdmin();

  async function check(respond: () => Response, error: string) {
    const server = Bun.serve({
      fetch: respond,
      hostname: '127.0.0.1',
      port: 0,
    });

    const address = server.url.origin;

    onTestFinished(() => server.stop(true));

    expect(await connect(headers, address)).toEqual({
      body: { error: error.replace('ADDRESS', address) },
      status: 400,
    });
  }

  await check(
    () => new Response('foo', { status: 403 }),
    'This SearXNG doesn’t allow JSON. Add json to search.formats in its settings.yml'
  );

  await check(
    () => new Response('foo'),
    'The server at ADDRESS doesn’t answer like SearXNG'
  );

  expect(await connect(headers, 'http://169.254.169.254')).toEqual({
    body: { error: 'Couldn’t reach SearXNG at http://169.254.169.254' },
    status: 400,
  });
});
