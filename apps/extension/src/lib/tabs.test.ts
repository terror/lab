import { beforeEach, expect, test } from 'bun:test';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { openTabs, readTabs } from './tabs';

beforeEach(() => {
  fakeBrowser.reset();
});

test('the tabs to choose from are websites other than Lab', async () => {
  Object.assign(fakeBrowser.tabs, {
    query: async () => [
      { id: 1, title: 'Foo', url: 'https://foo.example/' },
      { id: 2, title: '', url: 'https://bar.example/' },
      { id: 3, title: 'Lab', url: 'https://lab.example/c/1' },
      { id: 4, title: 'Extensions', url: 'about:addons' },
    ],
  });

  expect(await openTabs('https://lab.example', true)).toEqual([
    { id: 1, title: 'Foo', url: 'https://foo.example/' },
    { id: 2, title: 'bar.example', url: 'https://bar.example/' },
  ]);
});

test('tabs that went to another page are named instead of read', async () => {
  Object.assign(fakeBrowser.tabs, {
    get: async (id: number) => ({ id, url: 'https://baz.example/' }),
  });

  const foo = { id: 1, title: 'Foo', url: 'https://foo.example/' };
  const bar = { id: 2, title: 'Bar', url: 'https://bar.example/' };

  expect([await readTabs([foo]), await readTabs([foo, bar])]).toEqual([
    {
      added: [],
      problem: 'Couldn’t read “Foo”. Open it and try again.',
    },
    {
      added: [],
      problem: 'Couldn’t read 2 of these tabs. Open them and try again.',
    },
  ]);
});
