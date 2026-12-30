import { renderWithRouter } from '@/test/helpers';
import { afterEach, expect, test, vi } from 'vitest';

import { Landing } from './landing';

afterEach(() => {
  vi.useRealTimers();
});

async function worn(day: Date) {
  vi.useFakeTimers({ now: day, toFake: ['Date'] });

  const { screen } = await renderWithRouter(() => (
    <Landing busy={false} onSignIn={vi.fn()}>
      {null}
    </Landing>
  ));

  const outfit = screen.container
    .querySelector('[data-outfit]')
    ?.getAttribute('data-outfit');

  await screen.unmount();

  return outfit;
}

test('the flask dresses for the month and its holidays', async () => {
  expect([
    await worn(new Date(2026, 10, 15)),
    await worn(new Date(2026, 11, 25)),
  ]).toEqual(['leaves', 'santa-hat']);
});
