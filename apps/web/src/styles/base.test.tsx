import '@/index.css';
import { Input } from '@/components/ui/input';
import { emulateTouch } from '@/test/helpers';
import { expect, onTestFinished, test } from 'vitest';
import { render } from 'vitest-browser-react';

test('fields are large enough on touch screens that phones don’t zoom in', async () => {
  document.documentElement.style.fontSize = '75%';

  onTestFinished(() => {
    document.documentElement.style.fontSize = '';
  });

  const screen = await render(<Input className='text-sm' />);

  const field = screen.getByRole('textbox').element();

  expect(getComputedStyle(field).fontSize).toBe('10.5px');

  await emulateTouch();

  await expect.poll(() => getComputedStyle(field).fontSize).toBe('16px');
});
