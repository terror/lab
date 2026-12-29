import '@/index.css';
import { emulateTouch, renderWithQuery } from '@/test/helpers';
import { expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';

import { QueuedMessage, UserMessage } from './user-message';

test('a message steering the answer says so', async () => {
  const { screen } = await renderWithQuery(
    <QueuedMessage
      bubble={{
        author: { id: 'foo', image: null, name: 'foo' },
        id: 'foo',
        text: 'bar',
      }}
      next
      steering
    />
  );

  expect(screen.container.textContent).toBe('barSteering');
});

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
    <QueuedMessage bubble={{ id: 'foo', text: '> **bar**\n\nbaz' }} />
  );

  expect({
    quote: screen.container.querySelector('blockquote')?.textContent,
    text: screen.container.textContent,
  }).toEqual({ quote: 'bar', text: 'barbazQueued' });
});

test('the escape that ends a composition keeps editing the message', async () => {
  const { screen } = await renderWithQuery(
    <UserMessage
      bubble={{ id: 'foo', text: 'bar' }}
      entryId={1}
      onEdit={vi.fn()}
    />
  );

  await screen.getByRole('button', { name: 'Edit' }).click();

  const input = screen.getByRole('textbox', { name: 'Message' });

  await input.fill('baz');

  input.element().dispatchEvent(
    new KeyboardEvent('keydown', {
      bubbles: true,
      isComposing: true,
      key: 'Escape',
    })
  );

  await new Promise((resolve) => setTimeout(resolve));

  expect(input.query()?.textContent).toBe('baz');
});

test('holding a message on a phone opens its menu', async () => {
  await emulateTouch();
  await page.viewport(400, 700);

  const writeText = vi
    .spyOn(navigator.clipboard, 'writeText')
    .mockResolvedValue();

  writeText.mockClear();

  const { screen } = await renderWithQuery(
    <UserMessage
      bubble={{ id: 'foo', text: 'bar' }}
      entryId={1}
      onEdit={vi.fn()}
    />
  );

  const hold = () =>
    screen
      .getByText('bar')
      .element()
      .dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
      );

  hold();

  await screen.getByRole('menuitem', { name: 'Copy' }).click();

  expect(writeText.mock.calls).toEqual([['bar']]);

  await expect.element(screen.getByRole('menu')).not.toBeInTheDocument();

  hold();

  await screen.getByRole('menuitem', { name: 'Edit' }).click();

  await expect
    .element(screen.getByRole('textbox', { name: 'Message' }))
    .toHaveFocus();
});
