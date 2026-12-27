import '@/index.css';
import { expect, onTestFinished, test } from 'vitest';
import { render } from 'vitest-browser-react';
import { cdp } from 'vitest/browser';

async function inset(bottom: number) {
  await cdp().send('Emulation.setSafeAreaInsetsOverride', {
    insets: { bottom },
  });
}

test('padding grows to clear the home indicator', async () => {
  onTestFinished(() => inset(0));

  const screen = await render(<p className='pb-safe-6'>foo</p>);

  const padding = () =>
    getComputedStyle(screen.getByText('foo').element()).paddingBottom;

  expect(padding()).toBe('24px');

  await inset(34);

  await expect.poll(padding).toBe('34px');
});
