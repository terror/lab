import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';

import { TalkDemo } from './talk-demo';

test('Lab answers only when a message names it', async () => {
  const screen = await render(<TalkDemo />);

  const fritters = screen.getByText(/^Courgette fritters/);
  const naming = screen.getByRole('switch', { name: 'Write @Lab' });
  const send = screen.getByRole('button', { name: 'Send to the shared chat' });

  await expect.element(fritters).toBeVisible();

  await naming.click();
  await send.click();

  await expect.element(screen.getByText('toast')).toBeVisible();
  await expect.element(fritters).not.toBeInTheDocument();

  await naming.click();
  await send.click();

  await expect.element(fritters).toBeVisible();
  await expect.element(screen.getByText('toast')).not.toBeInTheDocument();
});
