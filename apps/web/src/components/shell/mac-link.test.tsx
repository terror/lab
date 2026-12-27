import { FakeEventSource, renderWithQuery, stubFetch } from '@/test/helpers';
import { afterEach, expect, test, vi } from 'vitest';

import { MacLink } from './mac-link';

afterEach(() => {
  delete window.labDesktop;
  vi.unstubAllGlobals();
});

async function open(id: string) {
  FakeEventSource.current = undefined;

  vi.stubGlobal('EventSource', FakeEventSource);

  stubFetch(() => Response.json({ mac: { id } }));

  const invoke = vi.fn((_command: string) =>
    Promise.resolve({ folder: '/foo', id: 'bar', name: 'baz' })
  );

  window.labDesktop = { invoke };

  await renderWithQuery(<MacLink />);

  return invoke;
}

test('the picked Mac connects', async () => {
  await open('bar');

  await expect
    .poll(() => FakeEventSource.current?.url.toString())
    .toBe(`${window.location.origin}/api/computer/mac/requests?device=bar`);
});

test('a Mac that is no longer picked stops sharing its folder', async () => {
  const invoke = await open('foo');

  await expect
    .poll(() => invoke.mock.calls.map(([command]) => command))
    .toContain('computer_leave');

  expect(FakeEventSource.current).toBeUndefined();
});
