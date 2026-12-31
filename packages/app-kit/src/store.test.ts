import { expect, spyOn, test } from 'bun:test';
import { runInNewContext } from 'node:vm';

import source from './store.js' with { type: 'text' };

type Args = { base?: string | null; key: string; value: string };

type Store = {
  delete: (key: string) => Promise<void>;
  get: (key: string) => Promise<unknown>;
  set: (key: string, value: unknown) => Promise<void>;
  update: (
    key: string,
    change: (value: string[] | null) => unknown
  ) => Promise<unknown>;
  watch: (key: string, run: (value: unknown) => void) => () => void;
};

function server() {
  const saved = new Map<string, string>();

  const screens: ((key?: string) => void)[] = [];

  const announce = (key: string) => screens.forEach((changed) => changed(key));

  const methods: Record<string, (args: Args) => unknown> = {
    'store.delete': ({ key }) => {
      saved.delete(key);
      announce(key);
    },
    'store.get': ({ key }) => saved.get(key) ?? null,
    'store.set': ({ key, value }) => {
      if (value === '"full"') {
        throw new Error('foo');
      }

      saved.set(key, value);
      announce(key);
    },
    'store.swap': ({ base, key, value }) => {
      const current = saved.get(key) ?? null;

      if (current !== base) {
        return { saved: false, value: current };
      }

      saved.set(key, value);
      announce(key);

      return { saved: true, value };
    },
  };

  return {
    open() {
      const { changed, store } = runInNewContext(`${source}; createStore`, {
        setTimeout: (run: () => void) => setTimeout(run, 1),
      })(
        async (method: string, args: Args) => {
          await Bun.sleep(1);

          return methods[method]?.(args);
        },
        () => undefined
      ) as { changed: (key?: string) => void; store: Store };

      screens.push(changed);

      return store;
    },
    saved,
  };
}

function seen(store: Store, key: string) {
  const values: unknown[] = [];

  const stop = store.watch(key, (value) => values.push(structuredClone(value)));

  return { stop, values };
}

test('every screen ends up with everything added at the same time', async () => {
  const lab = server();

  const [left, right] = [lab.open(), lab.open()];

  const screens = [seen(left, 'foo'), seen(right, 'foo')];

  await Bun.sleep(5);

  await Promise.all([
    left.update('foo', (items) => [...(items ?? []), 'bar']),
    left.update('foo', (items) => [...(items ?? []), 'baz']),
    right.update('foo', (items) => {
      items?.push('qux');

      return items ? undefined : ['qux'];
    }),
  ]);

  await Bun.sleep(5);

  const stored = JSON.parse(lab.saved.get('foo') ?? '');

  expect({
    stored: stored.toSorted(),
    first: screens.map(({ values }) => values[0]),
    last: screens.map(({ values }) => values.at(-1)),
  }).toEqual({
    stored: ['bar', 'baz', 'qux'],
    first: [null, null],
    last: [stored, stored],
  });
});

test('a change shows at once and is taken back when it can’t be saved', async () => {
  const store = server().open();

  const { values } = seen(store, 'foo');

  await store.set('foo', 'bar');

  const failed = store.set('foo', 'full').catch(({ message }) => message);

  const during = values.at(-1);

  expect({ during, failed: await failed }).toEqual({
    during: 'full',
    failed: 'foo',
  });

  await Bun.sleep(5);

  expect(values).toEqual(['bar', 'full', 'bar']);
});

test('a watcher hears a removed value and nothing after it stops', async () => {
  const lab = server();

  const [left, right] = [lab.open(), lab.open()];

  await left.set('foo', 'bar');

  const { stop, values } = seen(right, 'foo');

  await Bun.sleep(5);

  const later = seen(right, 'foo');

  await left.delete('foo');
  await Bun.sleep(5);

  stop();

  await left.set('foo', 'baz');
  await Bun.sleep(5);

  expect({ later: later.values, values }).toEqual({
    later: ['bar', null, 'baz'],
    values: ['bar', null],
  });
});

test('a watcher keeps hearing changes when an earlier one stops twice', async () => {
  const lab = server();

  const store = lab.open();

  const { stop } = seen(store, 'foo');

  stop();

  const { values } = seen(store, 'foo');

  await Bun.sleep(5);

  stop();

  await lab.open().set('foo', 'bar');
  await Bun.sleep(5);

  expect(values).toEqual([null, 'bar']);
});

test('a watcher hears a value that couldn’t be read at first', async () => {
  const lab = server();

  lab.saved.set('foo', '"bar"');

  spyOn(lab.saved, 'get').mockImplementationOnce(() => {
    throw new Error('baz');
  });

  const { values } = seen(lab.open(), 'foo');

  await Bun.sleep(20);

  expect(values).toEqual(['bar']);
});
