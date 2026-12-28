import '@/index.css';
import { reduceMotion } from '@/test/helpers';
import { expect, onTestFinished, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';

import type { Performer, Scene } from './scene';
import { SceneLayer } from './scene-layer';

const day = new Date(2026, 0, 1);

function sceneOf(load: Scene['load']): Scene {
  return {
    label: 'foo',
    load,
    outfit: { name: 'bar', pieces: [] },
    season: { from: 101, to: 1231 },
  };
}

function fakePerformer() {
  return {
    cue: vi.fn<Performer['cue']>(),
    draw: vi.fn<Performer['draw']>(),
    step: vi.fn<Performer['step']>(),
  };
}

function wait(ms: number) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

test('a scene that breaks is reported and removed', async () => {
  const report = vi.spyOn(console, 'error').mockImplementation(() => {});

  async function breaks(load: Scene['load'], error: Error) {
    const screen = await render(
      <SceneLayer day={day} draft='' scene={sceneOf(load)} sending={false} />
    );

    await expect.poll(() => screen.container.innerHTML).toBe('');

    expect(report.mock.calls.flat()).toContain(error);

    await screen.unmount();
  }

  const error = new Error('bar');

  const fail = () => {
    throw error;
  };

  await breaks(() => Promise.reject(error), error);
  await breaks(async () => () => ({ ...fakePerformer(), step: fail }), error);
  await breaks(async () => () => ({ ...fakePerformer(), draw: fail }), error);
});

test('reduced motion draws one still frame, hears no cues, and redraws when the theme changes', async () => {
  await reduceMotion();

  onTestFinished(() => document.documentElement.classList.remove('dark'));

  const performer = fakePerformer();
  const scene = sceneOf(async () => () => performer);
  const inks: string[] = [];

  performer.draw.mockImplementation((_context, stage) => {
    inks.push(stage.ink('background'));
  });

  const screen = await render(
    <SceneLayer day={day} draft='' scene={scene} sending={false} />
  );

  await expect.poll(() => inks).toEqual(['oklch(1 0 0)']);

  await screen.rerender(
    <SceneLayer day={day} draft='bar' scene={scene} sending />
  );

  await wait(100);

  expect({ cues: performer.cue.mock.calls, inks }).toEqual({
    cues: [],
    inks: ['oklch(1 0 0)'],
  });

  document.documentElement.classList.add('dark');

  await expect.poll(() => inks).toEqual(['oklch(1 0 0)', 'oklch(0.145 0 0)']);
});
