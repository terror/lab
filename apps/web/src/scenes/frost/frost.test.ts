import { random } from '@/lib/feel/seed';
import { painted, run, stage } from '@/test/scenes';
import { expect, test } from 'vitest';

import { frost } from './frost';

const day = new Date(2026, 0, 1);

test('typing melts some frost, and sending clears it until it grows back', () => {
  const performer = frost(day, random('foo'));

  run(performer, 60);

  const grown = painted(performer).length;

  performer.cue('type', stage);
  run(performer, 0.2);

  expect(painted(performer).length).toBeLessThan(grown);

  performer.cue('send', stage);
  run(performer, 1.4);

  expect(painted(performer)).toEqual([]);

  run(performer, 60);

  expect(painted(performer).length).toBe(grown);
});
