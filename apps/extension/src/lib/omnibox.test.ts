import { expect, mock, spyOn, test } from 'bun:test';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { storage } from 'wxt/utils/storage';

import { addressFor, suggest } from './omnibox';

test('the address bar finds chats and opens the best match', async () => {
  Object.assign(fakeBrowser.permissions, { contains: async () => true });

  const chats = [
    { id: 1, title: '<b>foo</b> & bar' },
    { id: 2, title: 'baz' },
  ];

  const respond = mock(async () => Response.json({ chats }));

  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(respond, { preconnect: () => undefined })
  );

  expect(await suggest('foo')).toEqual([]);
  expect(await addressFor('foo')).toBeUndefined();

  await storage.setItem('local:server', 'https://foo.example');

  expect(await suggest('foo')).toEqual([
    {
      content: 'https://foo.example/c/1',
      description: '&lt;b&gt;foo&lt;/b&gt; &amp; bar',
    },
    { content: 'https://foo.example/c/2', description: 'baz' },
  ]);

  expect(await addressFor('https://foo.example/c/2')).toBe(
    'https://foo.example/c/2'
  );

  expect(await addressFor('foo')).toBe('https://foo.example/c/1');

  respond.mockResolvedValue(Response.json({ chats: [] }));

  expect(await addressFor('foo')).toBe('https://foo.example/');

  mock.restore();
  fakeBrowser.reset();
});
