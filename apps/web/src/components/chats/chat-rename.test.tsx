import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { RenameInput } from './chat-rename';

test('a rename left as it was cancels when the chat gets a new title', async () => {
  const cancel = vi.fn();
  const submit = vi.fn();

  const rename = (initial: string) => (
    <RenameInput initial={initial} onCancel={cancel} onSubmit={submit} />
  );

  const screen = await render(rename('foo'));

  await screen.rerender(rename('bar'));

  await userEvent.keyboard('{Enter}');

  expect([cancel.mock.calls, submit.mock.calls]).toEqual([[[]], []]);
});

test('the enter that ends a composition does not rename the chat', async () => {
  const submit = vi.fn();

  const screen = await render(
    <RenameInput initial='foo' onCancel={() => {}} onSubmit={submit} />
  );

  const input = screen.getByRole('textbox', { name: 'Chat title' });

  await input.fill('bar');

  input.element().dispatchEvent(
    new KeyboardEvent('keydown', {
      bubbles: true,
      isComposing: true,
      key: 'Enter',
    })
  );

  expect(submit.mock.calls).toEqual([]);
});
