import '@/index.css';
import type { UserBubble } from '@/lib/chat/bubbles';
import { emulateTouch, renderWithQuery } from '@/test/helpers';
import { expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';

import { QueuedMessage, UserMessage } from './user-message';

const bubble: UserBubble = {
  files: [],
  id: 'foo',
  images: [],
  sender: { kind: 'owner' },
  text: 'bar',
};

test('a message steering the answer says so', async () => {
  const { screen } = await renderWithQuery(
    <QueuedMessage
      bubble={{
        ...bubble,
        sender: { asked: true, id: 'foo', kind: 'person', name: 'foo' },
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
    <QueuedMessage bubble={bubble} onCancel={onCancel} />
  );

  await screen.getByRole('button', { name: 'Cancel queued message' }).click();

  expect({
    cancels: onCancel.mock.calls.length,
    text: screen.container.textContent,
  }).toEqual({ cancels: 1, text: 'barQueued' });
});

test('what a message points at is marked, and Lab only in a shared chat', async () => {
  const { screen } = await renderWithQuery(
    <UserMessage
      bubble={{ ...bubble, names: ['foo bar'], text: '@Lab @foo bar @baz' }}
    />
  );

  expect(
    [...screen.container.querySelectorAll('[data-slot=mention]')].map(
      ({ textContent }) => textContent
    )
  ).toEqual(['@foo bar']);
});

test('a quote shows apart from the message under it', async () => {
  const { screen } = await renderWithQuery(
    <QueuedMessage bubble={{ ...bubble, text: '> **bar**\n\nbaz' }} />
  );

  expect({
    quote: screen.container.querySelector('blockquote')?.textContent,
    text: screen.container.textContent,
  }).toEqual({ quote: 'bar', text: 'barbazQueued' });
});

test('a skill shows by name over the message under it', async () => {
  const { screen } = await renderWithQuery(
    <QueuedMessage
      bubble={{ ...bubble, text: 'Use the “bar” skill.\n\nbaz' }}
    />
  );

  expect(screen.container.textContent).toBe('Skill:barbazQueued');
});

test('the escape that ends a composition keeps editing the message', async () => {
  const { screen } = await renderWithQuery(
    <UserMessage bubble={bubble} entryId={1} onEdit={vi.fn()} />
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
    <UserMessage bubble={bubble} entryId={1} onEdit={vi.fn()} />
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

test('editing a held message takes the keyboard from the message box', async () => {
  await emulateTouch();
  await page.viewport(400, 700);

  const { screen } = await renderWithQuery(
    <>
      <input aria-label='qux' />
      <UserMessage bubble={bubble} entryId={1} onEdit={vi.fn()} />
    </>
  );

  await screen.getByRole('textbox', { name: 'qux' }).click();

  screen
    .getByText('bar')
    .element()
    .dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    );

  await screen.getByRole('menuitem', { name: 'Edit' }).click();

  await new Promise((resolve) => setTimeout(resolve, 50));

  await expect
    .element(screen.getByRole('textbox', { name: 'Message' }))
    .toHaveFocus();
});
