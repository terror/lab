import { expect, onTestFinished, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { SpendChart } from './spend-chart';

const daily = [
  { cost: 0, date: '2026-01-01', tokens: 0 },
  { cost: 2, date: '2026-01-02', tokens: 10 },
  { cost: 1, date: '2026-01-03', tokens: 5 },
];

async function renderChart() {
  vi.useFakeTimers({ now: new Date('2026-06-01T12:00:00Z'), toFake: ['Date'] });

  onTestFinished(() => {
    vi.useRealTimers();
  });

  return render(<SpendChart daily={daily} rise={false} />);
}

test('daily spend names its peak day', async () => {
  const screen = await renderChart();

  await expect
    .element(screen.getByText(/^Most on/))
    .toHaveTextContent('Most on Jan 2 · $2.00');
});

test('focusing a day writes it into the caption', async () => {
  const screen = await renderChart();

  const day = screen.getByRole('button', { name: 'Jan 3: $1.00, 5 tokens' });

  await expect.element(day).toBeVisible();

  day.element().focus();

  await expect
    .element(screen.getByText(/^Jan 3 ·/))
    .toHaveTextContent('Jan 3 · $1.00 · 5 tokens');
});

test('one day takes Tab, and the arrow keys reach the rest', async () => {
  const screen = await renderChart();

  const day = screen.getByRole('button', { name: 'Jan 3: $1.00, 5 tokens' });

  await expect.element(day).toBeVisible();

  day.element().focus();

  await userEvent.keyboard('{ArrowLeft}');

  const previous = screen.getByRole('button', {
    name: 'Jan 2: $2.00, 10 tokens',
  });

  await expect.element(previous).toHaveFocus();

  expect(
    screen
      .getByRole('button', { name: /^Jan/ })
      .elements()
      .map((bar) => bar.getAttribute('tabindex'))
  ).toEqual(['-1', '0', '-1']);
});
