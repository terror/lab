import '@/index.css';
import { expect, onTestFinished, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { YearChart } from './year-chart';

const daily = Array.from({ length: 365 }, (_, index) => ({
  cost: 0,
  date: new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10),
  tokens: index,
}));

async function renderYear(width: string, days = daily) {
  vi.useFakeTimers({ now: new Date('2026-12-31T12:00:00Z'), toFake: ['Date'] });

  onTestFinished(() => {
    vi.useRealTimers();
  });

  return render(
    <div className={width}>
      <YearChart daily={days} />
    </div>
  );
}

async function measure(width: string) {
  const screen = await renderYear(width);

  const box = (name: string) =>
    screen.getByRole('button', { name }).element().getBoundingClientRect();

  const first = box('Jan 5: 4 tokens');
  const second = box('Dec 28: 361 tokens');

  await screen.unmount();

  return {
    aligned: Math.abs(first.top - second.top) < 1,
    even: Math.abs(first.width - second.width) < 0.5,
  };
}

test('the year names its busiest day until you reach another', async () => {
  const screen = await renderYear('w-180');

  await expect
    .element(screen.getByText(/^Most on/))
    .toHaveTextContent('Most on Dec 31 · 364 tokens');

  screen.getByRole('button', { name: 'Dec 31: 364 tokens' }).element().focus();

  await userEvent.keyboard('{ArrowLeft}{ArrowUp}');

  await expect
    .element(screen.getByRole('button', { name: 'Dec 23: 356 tokens' }))
    .toHaveFocus();

  await expect
    .element(screen.getByText(/^Dec 23 ·/))
    .toHaveTextContent('Dec 23 · 356 tokens');
});

test('the halves of the year sit side by side, and stack when narrow', async () => {
  expect([await measure('w-180'), await measure('w-85')]).toEqual([
    { aligned: true, even: true },
    { aligned: false, even: true },
  ]);
});

test('a year without any use shows nothing', async () => {
  const screen = await renderYear(
    'w-180',
    daily.map((day) => ({ ...day, tokens: 0 }))
  );

  expect(screen.container.querySelector('figure')).toBeNull();
});
