import { afterEach, expect, mock, spyOn, test } from 'bun:test';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { storage } from 'wxt/utils/storage';

import { showBadge } from './badge';

afterEach(() => {
  mock.restore();
  fakeBrowser.reset();
});

test('the badge counts each chat that needs you once', async () => {
  const setBadgeText = mock(async () => undefined);

  Object.assign(fakeBrowser.action, { setBadgeText });
  Object.assign(fakeBrowser.permissions, { contains: async () => true });

  const respond = mock(async () =>
    Response.json({
      chats: [{ id: 1 }, { id: 2 }],
      messages: [{ id: 2 }],
      waiting: [],
    })
  );

  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(respond, { preconnect: () => undefined })
  );

  await showBadge();

  await storage.setItem('local:server', 'https://foo.example');

  await showBadge();

  respond.mockResolvedValue(new Response(null, { status: 401 }));

  await showBadge();

  expect(setBadgeText.mock.calls).toEqual([
    [{ text: '' }],
    [{ text: '2' }],
    [{ text: '' }],
  ] as never);

  expect(respond).toHaveBeenCalledTimes(2);
});
