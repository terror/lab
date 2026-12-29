import { renderWithQuery } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { TimeInput } from './time-input';

test('common times open near the current one', async () => {
  const onChange = vi.fn();

  const { screen } = await renderWithQuery(
    <TimeInput id='foo' onChange={onChange} value='17:10' />
  );

  await screen.getByRole('button', { name: 'Common times' }).click();

  await expect
    .element(screen.getByRole('menuitemradio', { name: '5:00 PM' }))
    .toBeInViewport();

  await screen.getByRole('menuitemradio', { name: '5:30 PM' }).click();

  expect(onChange.mock.calls).toEqual([['17:30']]);
});
