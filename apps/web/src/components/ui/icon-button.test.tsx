import '@/index.css';
import { emulateTouch } from '@/test/helpers';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';

import { IconButton } from './icon-button';
import { TooltipProvider } from './tooltip';

test('an icon button shows its short name on hover and keeps the full one for screen readers', async () => {
  const screen = await render(
    <TooltipProvider>
      <IconButton label='foo bar' tip='foo' />
    </TooltipProvider>
  );

  await screen.getByRole('button', { exact: true, name: 'foo bar' }).hover();

  await expect.element(screen.getByRole('tooltip')).toHaveTextContent('foo');
});

test('an icon button keeps its name off the screen by touch', async () => {
  await emulateTouch();

  const screen = await render(
    <TooltipProvider>
      <IconButton label='foo' />
    </TooltipProvider>
  );

  (screen.getByRole('button').element() as HTMLElement).focus();

  await expect
    .poll(() => document.querySelector('[data-slot=tooltip-content]'))
    .not.toBeVisible();
});
