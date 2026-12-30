import { reduceMotion } from '@/test/helpers';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { Landing } from './landing';

test('typed questions stay in the chat with their answers', async () => {
  await reduceMotion();

  const screen = await render(
    <Landing busy={false} onSignIn={vi.fn()}>
      {null}
    </Landing>
  );

  const asked = () =>
    [...screen.container.querySelectorAll('article')]
      .slice(0, 3)
      .map((turn) => [
        turn.querySelector('h2')?.textContent,
        turn.querySelector('h2 ~ p, div ~ div > p')?.textContent,
      ]);

  const input = screen.getByRole('textbox', { name: 'Message' });

  for (const question of ['foo', 'bar', 'Can you search the web?']) {
    await input.fill(question);
    await userEvent.keyboard('{Enter}');
  }

  expect(asked()).toEqual([
    ['foo', 'That isn’t on this page'],
    ['bar', 'That isn’t on this page'],
    ['Can you search the web?', 'Yes, I search the web'],
  ]);

  await expect.element(input).toHaveFocus();
});

test('picking a question moves it into the chat and focuses its answer', async () => {
  const screen = await render(
    <Landing busy={false} onSignIn={vi.fn()}>
      {null}
    </Landing>
  );

  const question = screen.getByRole('button', { name: 'Who sees my chats?' });

  await question.click();

  await expect.element(question).not.toBeInTheDocument();

  await expect
    .element(screen.getByRole('article', { name: 'Who sees my chats?' }))
    .toHaveFocus();

  await expect.element(screen.getByText('Lab answered')).toBeInTheDocument();
});
