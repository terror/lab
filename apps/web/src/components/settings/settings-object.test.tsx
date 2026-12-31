import { inks } from '@/components/ui/outfit';
import { keysOf } from '@/lib/utils';
import { sceneFor, sceneOptions } from '@/scenes/scenes';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';

import { objects } from './objects';
import { SettingsObject } from './settings-object';

const day = new Date(2026, 0, 1);

test('every object paints with inks the outfits have, in every scene', () => {
  const painted = sceneOptions
    .slice(1)
    .flatMap(({ value }) =>
      Object.values(objects).flatMap((draw) =>
        draw(sceneFor(value, day)?.trimmings, false).flatMap(({ rows }) => rows)
      )
    )
    .join('');

  const known = new RegExp(`[.${keysOf(inks).join('')}]`, 'g');

  expect(painted.replaceAll(known, '')).toBe('');
});

async function countPieces(empty: boolean) {
  const screen = await render(
    <SettingsObject empty={empty} scene={undefined} section='trash' />
  );

  return screen.container.querySelectorAll('[data-outfit=plain] > g').length;
}

test('the basket is empty when the Trash is', async () => {
  expect([await countPieces(false), await countPieces(true)]).toEqual([3, 2]);
});
