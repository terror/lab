import { reduceMotion } from '@/test/helpers';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { Landing } from './landing';

test('the example run answers both decisions and keeps the focus', async () => {
  await reduceMotion();

  const screen = await render(
    <Landing busy={false} onSignIn={vi.fn()}>
      {null}
    </Landing>
  );

  const cases = [
    {
      answer: 'Fixed, and the backup just finished without an error.',
      decision: 'Approve',
      task: /^Fix a backup/,
    },
    {
      answer:
        'I’ll stay off your Mac, so I haven’t seen the script or its log.',
      decision: 'Deny',
      task: /^Fix a backup/,
    },
    {
      answer: 'I didn’t schedule anything.',
      decision: 'Deny',
      task: /^Choose a database/,
    },
  ];

  for (const { answer, decision, task } of cases) {
    await screen.getByRole('button', { name: task }).click();
    screen.getByRole('button', { name: decision }).element().focus();
    await userEvent.keyboard('{Enter}');

    await expect.element(screen.getByText(answer)).toBeVisible();

    await expect
      .element(screen.getByRole('region', { name: 'Example run' }))
      .toHaveFocus();
  }
});
