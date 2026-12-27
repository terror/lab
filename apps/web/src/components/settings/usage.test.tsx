import { renderWithRouter, stubFetch } from '@/test/helpers';
import { QueryClient } from '@tanstack/react-query';
import { expect, onTestFinished, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import { UsagePanel } from './usage';

async function renderUsage(fail = '') {
  vi.useFakeTimers({ now: new Date('2026-06-01T12:00:00Z'), toFake: ['Date'] });

  onTestFinished(() => {
    vi.useRealTimers();
  });

  const responses: Record<string, unknown> = {
    '/api/preferences': { preferences: {} },
    '/api/usage/budget': { limit: null, spent: 0 },
  };

  stubFetch(({ pathname, search }) =>
    fail !== '' && search.includes(fail)
      ? new Response(null, { status: 500 })
      : Response.json(
          responses[pathname] ?? {
            conversations: [],
            daily: [
              { cost: 0, date: '2026-01-01', tokens: 0 },
              { cost: 2, date: '2026-01-02', tokens: 10 },
              { cost: 1, date: '2026-01-03', tokens: 5 },
            ],
            models: [
              {
                cost: 3,
                input: 10,
                model: 'foo',
                name: 'Foo',
                output: 5,
                provider: 'bar',
                responses: 2,
              },
            ],
            summary: { cost: 3, input: 10, output: 5, responses: 2 },
          }
        )
  );

  return renderWithRouter(UsagePanel, {
    client: new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  });
}

test('daily spend names its peak day', async () => {
  const { screen } = await renderUsage();

  await expect
    .element(screen.getByText(/^Most on/))
    .toHaveTextContent('Most on Jan 2 · $2.00');
});

test('focusing a day writes it into the caption', async () => {
  const { screen } = await renderUsage();

  const day = screen.getByRole('button', { name: 'Jan 3: $1.00, 5 tokens' });

  await expect.element(day).toBeVisible();

  day.element().focus();

  await expect
    .element(screen.getByText(/^Jan 3 ·/))
    .toHaveTextContent('Jan 3 · $1.00 · 5 tokens');
});

test('one day takes Tab, and the arrow keys reach the rest', async () => {
  const { screen } = await renderUsage();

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

test('a range that fails to load shows the error instead of the last range', async () => {
  const { screen } = await renderUsage('days=7');

  await expect.element(screen.getByText(/^Most on/)).toBeVisible();

  await screen.getByRole('button', { name: '7 days' }).click();

  await expect.element(screen.getByText('Couldn’t load usage')).toBeVisible();
  await expect.element(screen.getByText(/^Most on/)).not.toBeInTheDocument();
});

test('usage stays when a refresh fails', async () => {
  const { client, screen } = await renderUsage();

  await expect.element(screen.getByText(/^Most on/)).toBeVisible();

  stubFetch(() => new Response(null, { status: 500 }));

  await client.invalidateQueries({ queryKey: ['usage'] });

  await new Promise((resolve) => setTimeout(resolve, 100));

  await expect.element(screen.getByText(/^Most on/)).toBeVisible();
});
