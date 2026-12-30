import { expect, test } from 'bun:test';
import { runInNewContext } from 'node:vm';

import code from './source.js' with { type: 'text' };

type Shown = { at: string | null; data: unknown; error: string | null };

type Sources = {
  changed: (key?: string) => void;
  source: (name: string, run: (shown: Shown) => void) => () => void;
};

test('a source shows new data, keeps the last when reading fails and stops', async () => {
  const replies: unknown[] = [
    { at: 'foo', error: null, value: '{"bar":1}', wait: 60_000 },
    { at: 'foo', error: 'baz', value: null, wait: 60_000 },
  ];

  const names: unknown[] = [];

  const { changed, source } = runInNewContext(`${code}; createSources`, {
    clearTimeout,
    setTimeout,
  })(
    async (_: string, { name }: { name: string }) => {
      names.push(name);

      const reply = replies.shift();

      if (!reply) {
        throw new Error('qux');
      }

      return reply;
    },
    () => undefined
  ) as Sources;

  const shown: Shown[] = [];

  const stop = source('btc', (next) => shown.push(structuredClone(next)));

  await Bun.sleep(1);
  changed('source:btc');
  changed('source:foo');
  changed('btc');
  await Bun.sleep(1);
  changed();
  await Bun.sleep(1);
  stop();
  changed('source:btc');
  await Bun.sleep(1);

  expect({ names, shown }).toEqual({
    names: ['btc', 'btc', 'btc'],
    shown: [
      { at: 'foo', data: { bar: 1 }, error: null },
      { at: 'foo', data: { bar: 1 }, error: 'baz' },
      { at: 'foo', data: { bar: 1 }, error: 'qux' },
    ],
  });
});
