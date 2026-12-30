import { reduceMotion } from '@/test/helpers';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { SharedChat } from './shared-chat';

test('the chat takes the focus of each button that goes away', async () => {
  await reduceMotion();

  const screen = await render(<SharedChat />);

  for (const name of [
    'Saturday works',
    '@Lab where can we go?',
    'Start over',
  ]) {
    screen.getByRole('button', { name }).element().focus();
    await userEvent.keyboard('{Enter}');

    await expect
      .element(screen.getByRole('log', { name: 'Example chat' }))
      .toHaveFocus();
  }
});
