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
