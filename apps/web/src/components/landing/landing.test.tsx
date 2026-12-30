import '@/index.css';
import { reduceMotion } from '@/test/helpers';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page, userEvent } from 'vitest/browser';

import { Landing } from './landing';

function renderLanding() {
  return render(
    <Landing busy={false} onSignIn={vi.fn()}>
      {null}
    </Landing>
  );
}

test('an ingredient turns into its result, and the page scrolls to it', async () => {
  await reduceMotion();
  await page.viewport(390, 700);

  const screen = await renderLanding();

  const cases = {
    'Dinner ideas': '“Dinner ideas at 5 PM”',
    'Will it fit': '“Will the sofa fit?”',
  };

  for (const [name, request] of Object.entries(cases)) {
    window.scrollTo(0, 0);
    await screen.getByRole('button', { name: request }).click();

    await expect
      .element(screen.getByRole('heading', { name }))
      .toBeInViewport({ ratio: 1 });
  }
});

test('an ingredient carried to the flask is poured out', async () => {
  const screen = await renderLanding();

  await userEvent.dragAndDrop(
    screen.getByRole('button', { name: '“Draw me a comet”' }),
    screen.getByRole('button', { name: 'Poke the flask' })
  );

  await expect
    .element(
      screen.getByRole('button', {
        name: 'A comet over a house. Show another version',
      }),
      { timeout: 5_000 }
    )
    .toBeVisible();
});
