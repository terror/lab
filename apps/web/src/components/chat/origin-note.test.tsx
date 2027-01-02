import { emitChat, openChat, replied, said } from '@/test/chat';
import { stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';
import '@/index.css';

async function open(chat: object | null) {
  stubFetch(({ pathname }) =>
    Response.json(
      pathname === '/api/conversations/1'
        ? { forks: [], id: 1, origin: { after: 3, chat, kind: 'fork' } }
        : {}
    )
  );

  const { screen } = await openChat();

  emitChat([said(1, 'foo'), replied(3, 'bar'), said(5, 'baz')]);

  return screen;
}

test('a fork says which chat it came from, where it starts', async () => {
  const screen = await open({ id: 2, title: 'qux' });

  const link = screen.getByRole('link', { name: 'qux' });

  await expect.element(link).toHaveAttribute('href', '/c/2?at=3');

  expect(screen.getByLabelText('Transcript').element().textContent).toMatch(
    /^foo.+barForked from quxbaz/
  );
});

test('a fork whose chat is gone has nothing to link to', async () => {
  const screen = await open(null);

  await expect
    .element(screen.getByText('Forked from a deleted chat'))
    .toBeVisible();

  expect(screen.getByRole('link').elements()).toEqual([]);
});
