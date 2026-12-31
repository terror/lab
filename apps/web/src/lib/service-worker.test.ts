import { beforeEach, expect, test, vi } from 'vitest';

async function installWorker() {
  const script = document.createElement('script');

  const loaded = new Promise((resolve) => {
    script.addEventListener('load', resolve);
  });

  script.src = '/sw.js';
  script.type = 'module';

  document.head.append(script);

  await loaded;

  script.remove();
}

function send(
  path: string,
  { client = 'foo', ...request }: Record<string, string> = {}
) {
  const respondWith = vi.fn<(response: Promise<Response>) => void>();
  const waitUntil = vi.fn<(work: Promise<void>) => void>();

  window.dispatchEvent(
    Object.assign(new Event('fetch'), {
      clientId: client,
      request: {
        cache: 'default',
        method: 'GET',
        mode: 'cors',
        url: new URL(path, window.location.origin).href,
        ...request,
      },
      respondWith,
      resultingClientId: client,
      waitUntil,
    })
  );

  return respondWith.mock.calls[0]?.[0];
}

const page = { destination: 'document', mode: 'navigate' };

async function text(response?: Promise<Response>) {
  return (await response)?.clone().text();
}

async function keptPaths() {
  const cache = await caches.open('data');

  return (await cache.keys()).map(({ url }) => new URL(url).pathname);
}

beforeEach(async () => {
  await installWorker();

  for (const name of await caches.keys()) {
    await caches.delete(name);
  }
});

async function dispatch(type: string, fields: object) {
  const waitUntil = vi.fn<(work: Promise<void>) => void>();

  window.dispatchEvent(Object.assign(new Event(type), fields, { waitUntil }));

  await waitUntil.mock.calls[0]?.[0];
}

test('a page that can’t be reached shows the last one, or the offline page', async () => {
  const offline = await caches.open('offline');

  await offline.put('/offline.html', new Response('foo'));

  const fetch = vi.spyOn(window, 'fetch').mockRejectedValue(new TypeError());

  expect([
    await text(send('/', page)),
    send('/', { ...page, destination: 'iframe' }),
  ]).toEqual(['foo', undefined]);

  fetch.mockResolvedValue(new Response('bar'));

  expect(await text(send('/', page))).toBe('bar');

  await expect
    .poll(async () => (await caches.open('shell')).match('/'))
    .toBeDefined();

  fetch.mockRejectedValue(new TypeError());

  expect(await text(send('/c/1', page))).toBe('bar');
});

test('an error from the host shows what was kept, however late it comes', async () => {
  const shell = await caches.open('shell');
  const data = await caches.open('data');

  await shell.put('/', new Response('foo'));
  await data.put('/api/projects', new Response('bar'));

  const late = Promise.withResolvers<Response>();

  vi.spyOn(window, 'fetch')
    .mockResolvedValueOnce(new Response('baz', { status: 502 }))
    .mockReturnValueOnce(late.promise);

  const answers = [
    text(send('/', { ...page, client: 'baz' })),
    text(send('/api/projects', { client: 'qux' })),
  ];

  await answers[0];

  late.resolve(new Response('baz', { status: 502 }));

  expect(await Promise.all(answers)).toEqual(['foo', 'bar']);
});

test('a slow opening shows what was kept, then catches up', async () => {
  const data = await caches.open('data');

  await data.put('/api/projects', new Response('foo'));

  const postMessage = vi.fn();

  vi.stubGlobal('clients', { get: async () => ({ postMessage }) });

  const slow = Promise.withResolvers<Response>();

  vi.spyOn(window, 'fetch')
    .mockResolvedValueOnce(new Response('shell'))
    .mockReturnValue(slow.promise);

  await send('/', { ...page, client: 'bar' });

  expect(await text(send('/api/projects', { client: 'bar' }))).toBe('foo');
  expect(postMessage).not.toHaveBeenCalled();

  slow.resolve(new Response('baz'));

  await expect
    .poll(() => postMessage.mock.calls)
    .toEqual([[{ fresh: true }, []]]);

  expect(await (await data.match('/api/projects'))?.text()).toBe('baz');
});

test('everything Lab waits for to open is kept', async () => {
  vi.spyOn(window, 'fetch').mockImplementation(async () => new Response('foo'));

  const paths = [
    '/api/conversations',
    '/api/conversations/people',
    '/api/conversations/shared',
    '/api/dictation',
    '/api/models',
    '/api/projects',
    '/api/w/2/conversations',
    '/api/w/2/conversations/1/view',
    '/api/w/2/conversations/people',
    '/api/w/2/conversations/shared',
    '/api/w/2/dictation',
    '/api/w/2/models',
    '/api/w/2/projects',
  ];

  for (const path of [...paths, '/api/w/0/projects', '/api/w/2/preferences']) {
    await send(path);
  }

  await expect.poll(async () => (await keptPaths()).toSorted()).toEqual(paths);
});

test('signing out or in as someone else removes what was kept', async () => {
  const fetch = vi.spyOn(window, 'fetch');

  const session = async (id?: string) => {
    fetch.mockResolvedValueOnce(Response.json(id ? { user: { id } } : null));

    await send('/api/auth/get-session');
  };

  const keep = async () => {
    fetch.mockResolvedValueOnce(new Response('foo'));

    await send('/api/projects');

    await expect.poll(keptPaths).toContain('/api/projects');
  };

  await session('foo');
  await expect.poll(keptPaths).toEqual(['/api/auth/get-session']);

  await keep();
  await session('bar');
  await expect.poll(keptPaths).toEqual(['/api/auth/get-session']);

  await keep();
  await session();
  await expect.poll(keptPaths).toEqual([]);

  await keep();

  fetch.mockResolvedValueOnce(new Response());

  await send('/api/auth/sign-out', { method: 'POST' });

  expect(await keptPaths()).toEqual([]);
});

test('leaving, trashing or signing out removes what was kept, also what was still loading', async () => {
  const fetch = vi.spyOn(window, 'fetch');

  const left = async (method: string, path: string) => {
    const data = await caches.open('data');
    const late = Promise.withResolvers<Response>();

    await data.put('/api/conversations/1/view', new Response('foo'));

    fetch
      .mockReturnValueOnce(late.promise)
      .mockResolvedValueOnce(new Response());

    const session = send('/api/auth/get-session');

    await send(path, { method });

    late.resolve(Response.json({ user: { id: 'foo' } }));

    await session;
    await new Promise((resolve) => setTimeout(resolve, 50));

    return keptPaths();
  };

  expect([
    await left('DELETE', '/api/conversations/1'),
    await left('DELETE', '/api/projects/1'),
    await left('POST', '/api/conversations/1/leave'),
    await left('POST', '/api/auth/sign-out'),
    await left('DELETE', '/api/w/2/conversations/1'),
    await left('DELETE', '/api/w/2/projects/1'),
    await left('POST', '/api/w/2/conversations/1/leave'),
  ]).toEqual([[], [], [], [], [], [], []]);
});

function pause() {
  return new Promise((resolve) => setTimeout(resolve, 50));
}

function refusals() {
  return Promise.all([send('/api/w/2/projects'), send('/api/w/3/projects')]);
}

function signOut() {
  return send('/api/auth/sign-out', { method: 'POST' });
}

test('nothing is left of the last person, whatever happens while the session loads', async () => {
  const fetch = vi.spyOn(window, 'fetch');

  const left = async (
    meanwhile: () => Promise<unknown> | undefined,
    during: boolean,
    id?: string
  ) => {
    await caches.delete('data');

    const data = await caches.open('data');

    await data.put(
      '/api/auth/get-session',
      Response.json({ user: { id: 'foo' } })
    );

    for (const path of [
      '/api/conversations',
      '/api/preferences',
      '/api/w/1/conversations',
      '/api/w/2/conversations',
    ]) {
      await data.put(path, new Response('foo'));
    }

    const late = Promise.withResolvers<Response>();

    const { readable, writable } = new TransformStream();

    const loaded = new Response(readable);

    fetch
      .mockReturnValueOnce(late.promise)
      .mockImplementation(async (request) =>
        (request as Request).method === 'POST'
          ? new Response()
          : new Response('{}', { status: 403 })
      );

    void send('/api/auth/get-session');

    if (during) {
      late.resolve(loaded);
      await pause();
    }

    await meanwhile();
    await pause();

    late.resolve(loaded);

    await Response.json(id ? { user: { id } } : null).body?.pipeTo(writable);
    await pause();

    const session = await caches.match('/api/auth/get-session');

    return [await keptPaths(), await session?.json()];
  };

  const nothing = [[], undefined];

  const next = [['/api/auth/get-session'], { user: { id: 'bar' } }];

  expect({
    refused: [
      await left(refusals, false, 'bar'),
      await left(refusals, true, 'bar'),
      await left(refusals, false),
      await left(refusals, true),
    ],
    signedOut: [
      await left(signOut, false, 'foo'),
      await left(signOut, true, 'foo'),
      await left(signOut, false, 'bar'),
      await left(signOut, true, 'bar'),
    ],
  }).toEqual({
    refused: [next, next, nothing, nothing],
    signedOut: [nothing, nothing, nothing, nothing],
  });
});

test('an answer being kept while its workspace is lost is removed', async () => {
  const fetch = vi.spyOn(window, 'fetch');

  const { readable, writable } = new TransformStream();

  fetch
    .mockResolvedValueOnce(new Response(readable))
    .mockResolvedValueOnce(new Response('{}', { status: 403 }));

  await send('/api/w/2/models');
  await new Promise((resolve) => setTimeout(resolve, 50));
  await send('/api/w/2/projects');
  await new Promise((resolve) => setTimeout(resolve, 50));

  await writable.close();

  await new Promise((resolve) => setTimeout(resolve, 50));

  expect(await keptPaths()).toEqual([]);
});

test('losing a workspace removes only what was kept of it, also what was still loading', async () => {
  const fetch = vi.spyOn(window, 'fetch');

  const all = [
    '/api/projects',
    '/api/w/2/conversations/1/view',
    '/api/w/2/projects',
    '/api/w/21/projects',
  ];

  const answered = async (path: string, status: number) => {
    const data = await caches.open('data');
    const late = Promise.withResolvers<Response>();

    for (const kept of all) {
      await data.put(kept, new Response('foo'));
    }

    fetch
      .mockReturnValueOnce(late.promise)
      .mockResolvedValueOnce(new Response('{}', { status }));

    const loading = send('/api/w/2/models');

    await send(path);
    await new Promise((resolve) => setTimeout(resolve, 50));

    late.resolve(new Response('foo'));

    await loading;
    await new Promise((resolve) => setTimeout(resolve, 50));

    const paths = (await keptPaths()).toSorted();

    await caches.delete('data');

    return paths;
  };

  const others = ['/api/projects', '/api/w/21/projects'];

  expect([
    await answered('/api/w/2/conversations/1/view', 403),
    await answered('/api/w/2/projects', 404),
    await answered('/api/w/2/conversations?foo', 404),
    await answered('/api/w/2/conversations/1/view', 404),
    await answered('/api/projects', 403),
  ]).toEqual([
    others,
    others,
    others,
    [
      '/api/projects',
      '/api/w/2/models',
      '/api/w/2/projects',
      '/api/w/21/projects',
    ],
    [
      '/api/w/2/conversations/1/view',
      '/api/w/2/models',
      '/api/w/2/projects',
      '/api/w/21/projects',
    ],
  ]);
});

test('a page and an asset that arrive while something is cleared are kept', async () => {
  const fetch = vi.spyOn(window, 'fetch');

  const arrived = async (path: string, name: string, request?: typeof page) => {
    const { readable, writable } = new TransformStream();

    fetch
      .mockResolvedValueOnce(new Response(readable))
      .mockResolvedValueOnce(new Response());

    await send(path, request);
    await pause();
    await send('/api/conversations/1', { method: 'DELETE' });
    await new Response('foo').body?.pipeTo(writable);
    await pause();

    const cache = await caches.open(name);

    return (await cache.match(path))?.text();
  };

  expect([
    await arrived('/', 'shell', page),
    await arrived('/assets/foo.js', 'assets'),
  ]).toEqual(['foo', 'foo']);
});

test('an asset is loaded once', async () => {
  const fetch = vi
    .spyOn(window, 'fetch')
    .mockResolvedValue(new Response('foo'));

  await send('/assets/foo.js');

  await expect
    .poll(async () => (await caches.open('assets')).match('/assets/foo.js'))
    .toBeDefined();

  expect(await text(send('/assets/foo.js'))).toBe('foo');
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('a pushed alert opens its chat in a window that is already open', async () => {
  const setAppBadge = vi.spyOn(navigator, 'setAppBadge').mockResolvedValue();

  const showNotification = vi.fn();

  const openWindow = vi.fn();

  const client = { focus: vi.fn(), postMessage: vi.fn() };

  const matchAll = vi
    .fn<(options: ClientQueryOptions) => Promise<object[]>>()
    .mockImplementationOnce(async ({ includeUncontrolled }) =>
      includeUncontrolled ? [client] : []
    )
    .mockResolvedValue([]);

  vi.stubGlobal('registration', { showNotification });
  vi.stubGlobal('clients', { matchAll, openWindow });

  await dispatch('push', {
    data: { json: () => ({ badge: 2, body: 'foo', id: 1, title: 'bar' }) },
  });

  const notification = { close: vi.fn(), data: 1 };

  await dispatch('notificationclick', { notification });
  await dispatch('notificationclick', { notification });

  expect([
    setAppBadge.mock.calls,
    showNotification.mock.calls,
    client.postMessage.mock.calls,
    openWindow.mock.calls,
  ]).toEqual([
    [[2]],
    [['bar', { body: 'foo', data: 1, icon: '/icon-192.png', tag: 'lab-1' }]],
    [[{ chat: 1 }, []]],
    [['/c/1']],
  ]);
});
