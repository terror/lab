import '@/index.css';
import { renderWithQuery } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { QueuedMessage } from './user-message';

test('a queued message says so after its text and can be cancelled', async () => {
  const onCancel = vi.fn();

  const { screen } = await renderWithQuery(
    <QueuedMessage bubble={{ id: 'foo', text: 'bar' }} onCancel={onCancel} />
  );

  await screen.getByRole('button', { name: 'Cancel queued message' }).click();

  expect({
    cancels: onCancel.mock.calls.length,
    text: screen.container.textContent,
  }).toEqual({ cancels: 1, text: 'barQueued' });
});

test('a quote shows apart from the message under it', async () => {
  const { screen } = await renderWithQuery(
    <QueuedMessage bubble={{ id: 'foo', text: '> bar\n\nbaz' }} />
  );

  expect({
    quote: screen.container.querySelector('blockquote')?.textContent,
    text: screen.container.textContent,
  }).toEqual({ quote: 'bar', text: 'barbazQueued' });
});
