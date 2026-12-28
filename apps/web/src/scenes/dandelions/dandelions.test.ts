import { random } from '@/lib/feel/seed';
import { painted, stage } from '@/test/scenes';
import { expect, test } from 'vitest';

import { dandelions } from './dandelions';

const day = new Date(2026, 0, 1);

test('typing shakes a seed loose, and sending blows every clock bare', () => {
  const performer = dandelions(day, random('foo'));

  performer.step(0, stage);

  const before = painted(performer).length;

  performer.cue('type', stage);

  expect(painted(performer).length).toBe(before + 3);

  performer.cue('send', stage);

  expect(painted(performer).length).toBe(before + 3 * 36);
});
