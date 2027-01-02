import '@/index.css';
import type { UserBubble } from '@/lib/chat/bubbles';
import { ToolConversation } from '@/lib/chat/tool-history';
import {
  emulateTouch,
  renderWithQuery,
  renderWithRouter,
  stubFetch,
} from '@/test/helpers';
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

test('a queued message says so after its text and can be cancelled', async () => {
  const onCancel = vi.fn();

  const { screen } = await renderWithQuery(
    <QueuedMessage bubble={bubble} onCancel={onCancel} state='queued' />
  );

  await screen.getByRole('button', { name: 'Cancel queued message' }).click();

  expect({
    cancels: onCancel.mock.calls.length,
    text: screen.container.textContent,
  }).toEqual({ cancels: 1, text: 'barQueued' });
});

test('a document can be edited once its message is sent', async () => {
  stubFetch(() => Response.json({ documents: [] }));

  const file = { name: 'foo.docx', uploadId: 'bar' };

  const { screen } = await renderWithRouter(() => (
    <ToolConversation value={1}>
      <QueuedMessage bubble={{ ...bubble, files: [file] }} state='queued' />
      <UserMessage
        bubble={{ ...bubble, files: [{ ...file, name: 'baz.docx' }] }}
        entryId={2}
      />
    </ToolConversation>
  ));

  const edit = screen.getByRole('link', { name: 'Edit' });

  await screen.getByRole('button', { name: 'Open foo.docx' }).click();

  await expect
    .element(
      screen.getByText('You can edit this file once Lab gets to the message.')
    )
    .toBeVisible();
  await expect.element(edit).not.toBeInTheDocument();

  await screen.getByRole('button', { name: 'Close' }).click();
  await screen.getByRole('button', { name: 'Open baz.docx' }).click();
  await expect.element(edit).toBeVisible();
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
    <QueuedMessage
      bubble={{ ...bubble, text: '> **bar**\n\nbaz' }}
      state='queued'
    />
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
      state='queued'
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

test('your own message says when you sent it, and a shared one once', async () => {
  const sent = new Date(2020, 0, 2, 15, 4).getTime();

  const { screen } = await renderWithQuery(
    <>
      <UserMessage bubble={bubble} entryId={1} sent={sent} />
      <UserMessage
        bubble={bubble}
        entryId={2}
        place='first'
        sent={sent}
        speaker={{ id: 'baz', image: null, name: 'baz' }}
      />
    </>
  );

  expect(
    [...screen.container.querySelectorAll('time')].map(
      ({ textContent }) => textContent
    )
  ).toEqual(['Jan 2, 2020 3:04 PM', 'Jan 2, 2020 3:04 PM']);
});

test('holding your message on a phone says when you sent it', async () => {
  await emulateTouch();
  await page.viewport(400, 700);

  const { screen } = await renderWithQuery(
    <UserMessage
      bubble={bubble}
      entryId={1}
      sent={new Date(2020, 0, 2, 15, 4).getTime()}
    />
  );

  const time = screen.getByText('Jan 2, 2020 3:04 PM');

  await expect.element(time).not.toBeVisible();

  screen
    .getByText('bar')
    .element()
    .dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    );

  await expect
    .element(screen.getByRole('menu').getByText(/3:04/))
    .toBeVisible();
});
