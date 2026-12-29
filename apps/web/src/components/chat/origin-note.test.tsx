import { FakeEventSource, renderWithRouter, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';
import '@/index.css';

import { Conversation } from './conversation';

function message(id: number, role: 'assistant' | 'user', text: string) {
  return {
    conversationId: 1,
    id,
    kind: `pi.${role}`,
    model: [{ content: [{ text, type: 'text' }], role, timestamp: 0 }],
  };
}

async function open(chat: object | null) {
  vi.stubGlobal('EventSource', FakeEventSource);

  stubFetch(({ pathname }) =>
    Response.json(
      pathname === '/api/conversations/1'
        ? { forks: [], id: 1, origin: { after: 3, chat, kind: 'fork' } }
        : {}
    )
  );

  const { screen } = await renderWithRouter(() => <Conversation id={1} />);

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  FakeEventSource.current?.emit('value', {
    conversation: { id: 1 },
    docs: {},
    entries: [
      message(1, 'user', 'foo'),
      message(3, 'assistant', 'bar'),
      message(5, 'user', 'baz'),
    ],
  });

  return screen;
}

test('a fork says which chat it came from, where it starts', async () => {
  const screen = await open({ id: 2, title: 'qux' });

  const link = screen.getByRole('link', { name: 'qux' });

  await expect.element(link).toHaveAttribute('href', '/c/2?at=3');

  expect(screen.getByLabelText('Transcript').element().textContent).toBe(
    'foobarForked from quxbaz'
  );
});

test('a fork whose chat is gone has nothing to link to', async () => {
  const screen = await open(null);

  await expect
    .element(screen.getByText('Forked from a deleted chat'))
    .toBeVisible();

  expect(screen.getByRole('link').elements()).toEqual([]);
});
