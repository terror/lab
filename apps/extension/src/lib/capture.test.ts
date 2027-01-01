import {
  beforeEach,
  expect,
  mock,
  onTestFinished,
  setSystemTime,
  test,
} from 'bun:test';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { capture, onCapture, subjectOf } from './capture';

beforeEach(() => {
  fakeBrowser.reset();
});

test('each menu item adds what was clicked', () => {
  const click = {
    editable: false,
    frameId: 1,
    frameUrl: 'https://baz.example',
    linkUrl: 'https://foo.example',
    pageUrl: 'https://bar.example',
    selectionText: 'baz',
    srcUrl: 'https://foo.example/bar.png',
  };

  const subjects = ['image', 'link', 'page', 'selection', 'another-lab'].map(
    (menuItemId) => subjectOf({ ...click, menuItemId })
  );

  expect(subjects).toEqual([
    { kind: 'image', url: 'https://foo.example/bar.png' },
    { kind: 'link', url: 'https://foo.example' },
    { kind: 'page' },
    {
      frameId: 1,
      kind: 'selection',
      source: 'https://baz.example',
      text: 'baz',
    },
    undefined,
  ]);
});

test('the panel in the same window takes what was just added, once', async () => {
  setSystemTime(1);
  onTestFinished(() => {
    setSystemTime();
  });

  Object.assign(fakeBrowser.windows, { getCurrent: async () => ({ id: 1 }) });

  const url = 'https://foo.example';

  const taken = mock();

  await capture({ kind: 'page' }, { id: 2, url, windowId: 1 });

  setSystemTime(60_001);

  const stop = onCapture(taken);

  await Bun.sleep(0);

  await capture({ kind: 'page' }, { id: 2, url, windowId: 3 });
  await Bun.sleep(0);

  expect(taken.mock.calls).toEqual([]);

  await capture({ kind: 'page' }, { id: 2, url, windowId: 1 });
  await Bun.sleep(0);

  stop();
  onCapture(taken)();
  await Bun.sleep(0);

  expect(taken.mock.calls).toEqual([
    [{ at: 60_001, subject: { kind: 'page' }, tabId: 2, url, windowId: 1 }],
  ]);
});
