import '@/index.css';
import { holdGlide } from '@/lib/feel/glide';
import { reduceMotion } from '@/test/helpers';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';

import { ComposerDock } from './composer-dock';

async function dockKeyframes() {
  const release = holdGlide({
    arriving: true,
    place: 'home',
    top: () => 300,
  });

  const screen = await render(
    <ComposerDock className='fixed top-0' place='chat'>
      <p>foo</p>
    </ComposerDock>
  );

  release();

  const glider = screen.getByText('foo').element().parentElement;

  return (glider?.getAnimations() ?? []).map((animation) => {
    const frames =
      animation.effect instanceof KeyframeEffect
        ? animation.effect.getKeyframes()
        : [];

    return [frames.at(0), frames.at(-1)].map((frame) => frame?.transform);
  });
}

test('the dock glides the composer down from where home held it', async () => {
  expect(await dockKeyframes()).toEqual([
    ['translateY(300px)', 'translateY(0px)'],
  ]);
});

test('under reduced motion the dock leaves the composer where it lands', async () => {
  await reduceMotion();

  expect(await dockKeyframes()).toEqual([]);
});

test('without a held position the dock stays still', async () => {
  const screen = await render(
    <ComposerDock place='chat'>
      <p>foo</p>
    </ComposerDock>
  );

  expect(
    screen.getByText('foo').element().parentElement?.getAnimations()
  ).toEqual([]);
});
