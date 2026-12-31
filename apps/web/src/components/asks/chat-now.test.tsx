import { renderWithRouter, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { ChatNow } from './chat-now';

function Now() {
  return <ChatNow id={1} />;
}

test('a side chat’s answer shows where you follow only that chat', async () => {
  stubFetch(() =>
    Response.json({
      asides: [{ failure: null, id: 1, preview: 'bar', title: 'foo' }],
      chats: [],
      messages: [],
      runs: [],
      waiting: [],
    })
  );

  const { screen } = await renderWithRouter(Now);

  await expect
    .poll(() => screen.getByRole('link').element().textContent)
    .toBe('foobarUnread');
});
