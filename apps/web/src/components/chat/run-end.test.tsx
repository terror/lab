import { emitChat, openChat, painted, said } from '@/test/chat';
import { hide, requestUrl, stubFetch } from '@/test/helpers';
import { afterEach, expect, test } from 'vitest';
import { page } from 'vitest/browser';

afterEach(() => {
  Reflect.deleteProperty(document, 'hidden');
});

async function open(summary: object = {}) {
  const fetch = stubFetch(() => Response.json(summary));

  const { client } = await openChat();

  return {
    requests: (method: string) =>
      fetch.mock.calls
        .filter(([, init]) => (init?.method ?? 'GET') === method)
        .map(([input]) => requestUrl(input).pathname),
    settled: () =>
      expect.poll(() => client.isMutating() + client.isFetching()).toBe(0),
  };
}

function arrive(run?: object, entries: object[] = []) {
  emitChat(entries, { live: { run } });
}

test('viewing an idle chat marks it read once it arrives, and loads it once', async () => {
  const { requests, settled } = await open();

  await new Promise(requestAnimationFrame);

  expect(requests('POST')).toEqual([]);

  arrive();

  await expect
    .poll(() => requests('POST'))
    .toEqual(['/api/conversations/1/read']);
  await settled();

  expect(
    requests('GET').filter((path) => path === '/api/conversations/1')
  ).toEqual(['/api/conversations/1']);
});

test('a message that arrives while a shared chat is open is read', async () => {
  const { requests, settled } = await open({
    shared: { owner: null, people: [] },
  });

  arrive(undefined, [said(1, 'foo')]);

  await expect.poll(() => requests('POST').length).toBeGreaterThan(0);

  await settled();

  const before = requests('POST').length;

  arrive(undefined, [said(1, 'foo'), said(2, 'foo')]);

  await expect.poll(() => requests('POST').length).toBe(before + 1);
});

test('a run that ends refreshes the chat it ran in', async () => {
  const { requests } = await open();

  arrive({});

  await expect
    .element(page.getByRole('button', { name: 'Stop' }))
    .toBeVisible();

  arrive();

  await expect
    .poll(() =>
      requests('GET').filter((path) => path === '/api/conversations/1')
    )
    .toHaveLength(2);

  expect(requests('POST')).toEqual(['/api/conversations/1/read']);
});

test('a chat in a hidden tab stays unread until the tab returns', async () => {
  hide(true);

  const { requests } = await open();

  const posts = () => requests('POST');

  arrive();

  await painted();

  expect(posts()).toEqual([]);

  hide(false);
  hide(true);
  hide(false);

  await expect.poll(posts).toEqual(['/api/conversations/1/read']);
});
