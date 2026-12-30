import { reduceMotion } from '@/test/helpers';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';

import { Week } from './week';

test('each choice shows an example that works', async () => {
  await reduceMotion();

  const screen = await render(<Week />);

  const button = (name: string) =>
    screen.getByRole('button', { exact: true, name });

  await button('Next week').click();

  await expect
    .element(screen.getByRole('checkbox', { name: /^Take the bins out/ }))
    .not.toBeChecked();

  await screen.getByRole('button', { name: /^Scheduled tasks/ }).click();

  for (let day = 0; day < 3; day += 1) {
    await button('Next day').click();
  }

  await expect
    .element(screen.getByText('On sale. Lab tells you.'))
    .toBeVisible();

  await screen.getByRole('button', { name: /^Memory/ }).click();
  await button('Forget “Bins go out on Thursday”').click();

  await expect
    .element(button('Undo forgetting “Bins go out on Thursday”'))
    .toBeVisible();

  await screen.getByRole('button', { name: /^Shared chats/ }).click();

  await expect
    .element(screen.getByRole('log', { name: 'Example chat' }))
    .toBeVisible();
});
