import { Toaster } from '@/components/ui/sonner';
import { renderWithQuery, sent, stubFetch } from '@/test/helpers';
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

test('the budget flask reads what share of the budget is spent', async () => {
  stubFetch(() => Response.json({ limit: 25, spent: 20 }));

  const { screen } = await renderWithQuery(<BudgetPanel />);

  const meter = screen.getByRole('meter', { name: 'Monthly budget used' });

  await expect.element(meter).toHaveAttribute('aria-valuenow', '80');
  await expect.element(meter).toHaveAttribute('data-tone', 'near');
});
