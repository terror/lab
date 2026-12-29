import {
  FakeEventSource,
  renderWithQuery,
  sent,
  stubFetch,
} from '@/test/helpers';
import { afterEach, expect, test, vi } from 'vitest';

import { MacLink } from './mac-link';

afterEach(() => {
  delete window.labDesktop;
  vi.unstubAllGlobals();
});

async function open(id: string) {
  FakeEventSource.current = undefined;

  vi.stubGlobal('EventSource', FakeEventSource);

  const fetch = stubFetch(({ pathname }) =>
    pathname === '/api/computer/places'
      ? Response.json({
          cloud: true,
          mac: { ask: false, folder: '/foo', id, name: 'baz' },
        })
      : Response.json({ error: 'foo' }, { status: 500 })
  );

  const invoke = vi.fn((_command: string) =>
    Promise.resolve({ folder: '/foo', id: 'bar', name: 'baz' })
  );

  window.labDesktop = { invoke };

  await renderWithQuery(<MacLink />);

  return { fetch, invoke };
}

test('the picked Mac connects and says that it asks first', async () => {
  const { fetch } = await open('bar');

  await expect
    .poll(() => FakeEventSource.current?.url.toString())
    .toBe(
      `${window.location.origin}/api/computer/mac/requests?device=bar&prompts=true`
    );

  await expect
    .poll(() => sent(fetch, 'PATCH')[0]?.[2])
    .toBe(
      JSON.stringify({
        mac: { ask: true, folder: '/foo', id: 'bar', name: 'baz' },
      })
    );
});

test('a Mac that is no longer picked stops sharing its folder', async () => {
  const { invoke } = await open('foo');

  await expect
    .poll(() => invoke.mock.calls.map(([command]) => command))
    .toContain('computer_leave');

  expect(FakeEventSource.current).toBeUndefined();
});
