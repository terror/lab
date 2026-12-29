import '@/index.css';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';

import { ClampedText } from './clamped-text';

function clamped(width: number, words: number) {
  return (
    <div style={{ width }}>
      <ClampedText>{'foo '.repeat(words)}</ClampedText>
    </div>
  );
}

test('text can be expanded once its box or its words change so it is cut', async () => {
  const screen = await render(clamped(600, 20));

  const more = screen.getByRole('button', { name: 'Show more' });

  await expect.element(more).not.toBeInTheDocument();

  await screen.rerender(clamped(100, 20));

  await expect.element(more).toBeVisible();

  await screen.rerender(clamped(600, 20));

  await expect.element(more).not.toBeInTheDocument();

  await screen.rerender(clamped(600, 200));

  await expect.element(more).toBeVisible();
});

test('blank lines are left out until the text is expanded', async () => {
  const screen = await render(
    <ClampedText>{'foo\n\nbar\n\nbaz\n\nbob'}</ClampedText>
  );

  const text = () => screen.container.querySelector('p')?.textContent;

  const before = text();

  await screen.getByRole('button', { name: 'Show more' }).click();

  expect([before, text()]).toEqual([
    'foo\nbar\nbaz\nbob',
    'foo\n\nbar\n\nbaz\n\nbob',
  ]);
});
