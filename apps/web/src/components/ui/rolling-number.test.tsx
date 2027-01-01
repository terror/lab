import { reduceMotion, renderWithQuery } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { RollingNumber } from './rolling-number';

async function shown() {
  const { screen } = await renderWithQuery(<RollingNumber value={1234} />);

  const rolled = vi.fn();

  screen.container
    .querySelector('number-flow-react')
    ?.addEventListener('animationsstart', rolled);

  await screen.rerender(<RollingNumber value={5678} />);

  const spoken = screen.container.querySelector('.sr-only')?.textContent;

  await screen.unmount();

  return { rolls: rolled.mock.calls.length, spoken };
}

test('a number rolls unless motion is reduced, and reads as one number', async () => {
  expect(await shown()).toEqual({ rolls: 1, spoken: '5,678' });

  await reduceMotion();

  expect(await shown()).toEqual({ rolls: 0, spoken: '5,678' });
});
