import '@/index.css';
import { renderWithRouter, stubFetch } from '@/test/helpers';
import { QueryClient } from '@tanstack/react-query';
import { expect, onTestFinished, test, vi } from 'vitest';
import { page } from 'vitest/browser';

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

test('a range that fails to load shows the error instead of the last range', async () => {
  const { screen } = await renderUsage('days=7');

  await expect.element(screen.getByText(/^Most on .* \$/)).toBeVisible();

  await screen.getByRole('button', { name: '7 days' }).click();

  await expect.element(screen.getByText('Couldn’t load usage')).toBeVisible();
  await expect
    .element(screen.getByText(/^Most on .* \$/))
    .not.toBeInTheDocument();
});

test('usage stays when a refresh fails', async () => {
  const { client, screen } = await renderUsage();

  await expect.element(screen.getByText(/^Most on .* \$/)).toBeVisible();

  stubFetch(() => new Response(null, { status: 500 }));

  await client.invalidateQueries({ queryKey: ['usage'] });

  await new Promise((resolve) => setTimeout(resolve, 100));

  await expect.element(screen.getByText(/^Most on .* \$/)).toBeVisible();
});

test('the ranges fit on a narrow phone', async () => {
  await page.viewport(272, 600);

  const { screen } = await renderUsage();

  const ranges = screen.getByRole('group', { name: 'Range' });

  await expect.element(ranges).toBeVisible();

  const { clientWidth, scrollWidth } = ranges.element();

  expect(scrollWidth).toBe(clientWidth);
});
