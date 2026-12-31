import { renderWithQuery } from '@/test/helpers';
import { expect, test } from 'vitest';

import { TaskClock } from './task-clock';

type Props = Parameters<typeof TaskClock>[0];

function transform(container: HTMLElement) {
  const line = container.querySelector('line');

  return line instanceof SVGElement ? line.style.transform : '';
}

async function hand(props: Props) {
  const { screen } = await renderWithQuery(<TaskClock {...props} />);

  return transform(screen.container);
}

async function sequence(steps: Props[]) {
  const [first, ...rest] = steps;

  const { screen } = await renderWithQuery(<TaskClock {...first} />);

  const seen = [transform(screen.container)];

  for (const step of rest) {
    await screen.rerender(<TaskClock {...step} />);

    seen.push(transform(screen.container));
  }

  return seen;
}

test('the hand turns with the wait', async () => {
  expect([
    await hand({}),
    await hand({ progress: 0.5 }),
    await hand({ progress: Number.NaN }),
    await hand({ progress: 2 }),
  ]).toEqual([
    'rotate(0deg)',
    'rotate(180deg)',
    'rotate(0deg)',
    'rotate(360deg)',
  ]);
});

test('the hand turns on past twelve only when a new wait starts', async () => {
  expect(
    await sequence([
      { progress: 0.75, since: 'foo' },
      { progress: 0.7, since: 'foo' },
      { progress: 0.25, since: 'bar' },
      { paused: true, progress: 0.1, since: 'bar' },
    ])
  ).toEqual([
    'rotate(270deg)',
    'rotate(252deg)',
    'rotate(450deg)',
    'rotate(450deg)',
  ]);
});

test('the hand winds one turn each time a task resumes', async () => {
  expect(
    await sequence([
      { progress: 0.25 },
      { paused: true, progress: 0.25 },
      { progress: 0.25 },
      { paused: true, progress: 0.25 },
      { progress: 0.25 },
    ])
  ).toEqual([
    'rotate(90deg)',
    'rotate(90deg)',
    'rotate(450deg)',
    'rotate(450deg)',
    'rotate(810deg)',
  ]);
});

test('the hand winds once when it appears for a task you just approved', async () => {
  const { screen } = await renderWithQuery(<TaskClock winds />);

  await expect.poll(() => transform(screen.container)).toBe('rotate(360deg)');
});
