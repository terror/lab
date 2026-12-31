import '@/index.css';
import { renderWithQuery } from '@/test/helpers';
import { expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';

import { Films } from './films';

test('the next film follows the one that ends', async () => {
  await page.viewport(1_280, 800);

  vi.useFakeTimers({
    toFake: [
      'cancelAnimationFrame',
      'clearTimeout',
      'performance',
      'requestAnimationFrame',
      'setTimeout',
    ],
  });

  const { screen } = await renderWithQuery(<Films />);

  const open = () =>
    screen
      .getByRole('button', { expanded: true })
      .elements()
      .map((button) => button.textContent);

  expect(open()).toEqual(['Ask for an app']);

  await expect
    .poll(() => screen.getByRole('button', { name: 'Pause' }).elements().length)
    .toBe(1);

  await vi.advanceTimersByTimeAsync(11_000);

  expect(open()).toEqual(['Ask for an app']);

  await vi.advanceTimersByTimeAsync(1_600);

  await expect.poll(open).toEqual(['Put it on a schedule']);
});
