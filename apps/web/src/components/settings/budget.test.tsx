import { Toaster } from '@/components/ui/sonner';
import { renderWithQuery, sent, stubFetch } from '@/test/helpers';
import { QueryClient } from '@tanstack/react-query';
import { expect, test } from 'vitest';

import { BudgetPanel } from './budget';

test('a removed budget comes back with Undo, even after leaving the page', async () => {
  const removed = Promise.withResolvers<Response>();

  const fetch = stubFetch((_, init) =>
    init?.body === '{"limit":null}'
      ? removed.promise
      : Response.json({ limit: 25, spent: 0 })
  );

  const { screen } = await renderWithQuery(
    <>
      <BudgetPanel />
      <Toaster />
    </>
  );

  await screen.getByRole('button', { name: 'Remove' }).click();
  await screen.rerender(<Toaster />);

  removed.resolve(Response.json({ limit: null, spent: 0 }));

  await expect.element(screen.getByText('Budget removed.')).toBeVisible();

  await screen.rerender(
    <>
      <BudgetPanel />
      <Toaster />
    </>
  );

  await screen.getByRole('button', { name: 'Undo' }).click();

  await expect
    .element(
      screen.getByRole('spinbutton', { name: 'Monthly budget in US dollars' })
    )
    .toHaveValue(25);

  expect(sent(fetch, 'PUT')).toEqual([
    ['PUT', '/api/usage/budget', '{"limit":null}'],
    ['PUT', '/api/usage/budget', '{"limit":25}'],
  ]);
});

test('a budget that fails to load can be retried', async () => {
  const answers = [new Response(null, { status: 500 })];

  stubFetch(
    () => answers.shift() ?? Response.json({ cap: null, limit: 25, spent: 0 })
  );

  const { screen } = await renderWithQuery(
    <BudgetPanel />,
    new QueryClient({ defaultOptions: { queries: { retry: false } } })
  );

  await expect
    .element(screen.getByRole('alert'))
    .toHaveTextContent('Couldn’t load your budget.');

  await screen.getByRole('button', { name: 'Retry' }).click();

  await expect.element(screen.getByText('Monthly budget')).toBeVisible();
});

test('the budget flask reads what share of the budget is spent', async () => {
  stubFetch(() => Response.json({ limit: 25, spent: 20 }));

  const { screen } = await renderWithQuery(<BudgetPanel />);

  const meter = screen.getByRole('meter', { name: 'Monthly budget used' });

  await expect.element(meter).toHaveAttribute('aria-valuenow', '80');
  await expect.element(meter).toHaveAttribute('data-tone', 'near');
});

test('a budget that is too high says so under the field', async () => {
  stubFetch((_, init) =>
    init?.method === 'PUT'
      ? Response.json({ error: 'foo' }, { status: 400 })
      : Response.json({ limit: null, spent: 0 })
  );

  const { screen } = await renderWithQuery(<BudgetPanel />);

  await screen.getByRole('spinbutton').fill('1000001');
  await screen.getByRole('button', { name: 'Save' }).click();

  await expect.element(screen.getByRole('alert')).toHaveTextContent('foo');
});
