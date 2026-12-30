import { expect, test } from 'vitest';

import { advance, begin, busy, ready, restart, type Demo } from './restart';

function ticks(demo: Demo, count: number) {
  return Array.from({ length: count }).reduce<Demo>(advance, demo);
}

test('a run survives restarts, and a command cut off is checked before it runs again', () => {
  const reading = restart(ticks(begin(ready), 3));

  const running = restart(ticks(reading, 5 + 7 + 3));

  const ended = ticks(running, 5 + 5 + 12 + 8);

  expect({ busy: busy(ended), log: ended.log }).toEqual({
    busy: false,
    log: [
      { title: 'Read readings.csv' },
      { failed: true, title: 'Run python import.py' },
      { title: 'Check which readings are already in' },
      { title: 'Run python import.py' },
      { title: 'Write the answer' },
    ],
  });
});
