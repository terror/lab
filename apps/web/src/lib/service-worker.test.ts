import { expect, test, vi } from 'vitest';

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

function open(destination: string) {
  const respondWith = vi.fn<(response: Promise<Response>) => void>();

  window.dispatchEvent(
    Object.assign(new Event('fetch'), {
      request: { destination, mode: 'navigate' },
      respondWith,
    })
  );

  return respondWith.mock.calls[0]?.[0];
}

async function dispatch(type: string, fields: object) {
  const waitUntil = vi.fn<(work: Promise<void>) => void>();

  window.dispatchEvent(Object.assign(new Event(type), fields, { waitUntil }));

  await waitUntil.mock.calls[0]?.[0];
}

test('a page that can’t be reached shows the offline page', async () => {
  await installWorker();

  const page = new Response('foo');

  vi.spyOn(caches, 'match').mockResolvedValue(page);

  const fetch = vi.spyOn(window, 'fetch').mockRejectedValue(new TypeError());

  expect([await open('document'), open('iframe')]).toEqual([page, undefined]);

  const online = new Response('bar');

  fetch.mockResolvedValue(online);

  expect(await open('document')).toBe(online);
});

test('a pushed alert opens its chat in a window that is already open', async () => {
  await installWorker();

  const setAppBadge = vi.spyOn(navigator, 'setAppBadge').mockResolvedValue();

  const showNotification = vi.fn();

  const openWindow = vi.fn();

  const page = { focus: vi.fn(), postMessage: vi.fn() };

  const matchAll = vi
    .fn<(options: ClientQueryOptions) => Promise<object[]>>()
    .mockImplementationOnce(async ({ includeUncontrolled }) =>
      includeUncontrolled ? [page] : []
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
    page.postMessage.mock.calls,
    openWindow.mock.calls,
  ]).toEqual([
    [[2]],
    [['bar', { body: 'foo', data: 1, icon: '/icon-192.png', tag: 'lab-1' }]],
    [[{ chat: 1 }, []]],
    [['/c/1']],
  ]);
});
