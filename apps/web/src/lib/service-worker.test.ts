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
