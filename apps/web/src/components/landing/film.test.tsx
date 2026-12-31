import '@/index.css';
import { Button } from '@/components/ui/button';
import { reduceMotion, renderWithQuery } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { Film, type FilmReel } from './film';

const film: FilmReel = {
  hold: 1,
  Scene: ({ answer, at, onAnswer }) => (
    <Button onClick={() => onAnswer('approved')}>
      {`${at.toFixed(1)} ${answer}`}
    </Button>
  ),
  seconds: 2,
};

async function show() {
  vi.useFakeTimers({
    toFake: ['cancelAnimationFrame', 'performance', 'requestAnimationFrame'],
  });

  const { screen } = await renderWithQuery(
    <div className='py-250'>
      <Film className='h-50' film={film} />
    </div>
  );

  const words = () =>
    screen
      .getByRole('button')
      .elements()
      .map((button) => button.ariaLabel ?? button.textContent);

  const reach = () =>
    screen.container
      .querySelector('.h-50')
      ?.scrollIntoView({ block: 'center' });

  const press = (name: string) => {
    const button = screen.getByRole('button', { name }).element();

    button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  };

  return { press, reach, words };
}

test('a film plays when you reach it, waits for your answer, and plays again', async () => {
  const { press, reach, words } = await show();

  expect(words()).toEqual(['1.0 undefined', 'Play again']);

  reach();

  await expect.poll(words).toEqual(['0.0 undefined', 'Pause']);

  await vi.advanceTimersByTimeAsync(600);
  press('Pause');
  await vi.advanceTimersByTimeAsync(1_000);

  await expect.poll(words).toEqual(['0.6 undefined', 'Play']);

  press('Play');
  await vi.advanceTimersByTimeAsync(3_000);

  await expect.poll(words).toEqual(['1.0 undefined', 'Play again']);

  press('1.0 undefined');
  await vi.advanceTimersByTimeAsync(3_000);

  await expect.poll(words).toEqual(['2.0 approved', 'Play again']);

  press('Play again');

  await expect.poll(words).toEqual(['0.0 undefined', 'Pause']);
});

test('with reduced motion a film rests on its last frame, and an answer skips to the end', async () => {
  await reduceMotion();

  const { press, reach, words } = await show();

  reach();

  await vi.advanceTimersByTimeAsync(3_000);

  expect(words()).toEqual(['1.0 undefined', 'Play again']);

  press('1.0 undefined');

  await expect.poll(words).toEqual(['2.0 approved', 'Play again']);
});
