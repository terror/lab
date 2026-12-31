import { reduceMotion, renderWithQuery } from '@/test/helpers';
import { expect, test } from 'vitest';

import { RollingNumber } from './rolling-number';

async function shown() {
  const { screen } = await renderWithQuery(<RollingNumber value={1234} />);

  const flow = screen.container.querySelector('number-flow-react');

  const animated = flow !== null && 'animated' in flow && flow.animated;
  const spoken = screen.container.querySelector('.sr-only')?.textContent;

  await screen.unmount();

  return { animated, spoken };
}

test('a number rolls unless motion is reduced, and reads as one number', async () => {
  expect(await shown()).toEqual({ animated: true, spoken: '1,234' });

  await reduceMotion();

  expect(await shown()).toEqual({ animated: false, spoken: '1,234' });
});
