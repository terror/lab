import { Button } from '@/components/ui/button';
import { useChooseFolder } from '@/lib/data/computer';
import {
  FakeEventSource,
  renderWithQuery,
  sent,
  stubFetch,
} from '@/test/helpers';
import { afterEach, expect, test, vi } from 'vitest';

import { MacLink } from './mac-link';

function ChooseFolder() {
  const choose = useChooseFolder();

  return <Button onClick={() => choose.mutate()}>foo</Button>;
}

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
    Promise.resolve({ folder: '/foo', id: 'bar', name: 'qux' })
  );

  window.labDesktop = { invoke };

  await renderWithQuery(<MacLink />);

  return { fetch, invoke };
}

test('the picked Mac connects and says what it is called and that it asks first', async () => {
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
        mac: { ask: true, folder: '/foo', id: 'bar', name: 'qux' },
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

test('a folder the server missed is sent again', async () => {
  const state = {
    device: { ask: false, folder: '/foo', id: 'bar', name: 'baz' },
    failed: false,
    mac: { ask: false, folder: '/foo', id: 'bar', name: 'baz' },
  };

  vi.stubGlobal('EventSource', FakeEventSource);

  const fetch = stubFetch((_url, init) => {
    if (init?.method !== 'PATCH') {
      return Response.json({ cloud: true, mac: state.mac });
    }

    if (!state.failed) {
      state.failed = true;

      return Response.json({ error: 'foo' }, { status: 500 });
    }

    state.mac = state.device;

    return Response.json({ mac: state.mac, network: 'ask' });
  });

  window.labDesktop = {
    invoke: vi.fn((command: string) => {
      if (command === 'computer_choose') {
        state.device = { ...state.device, folder: '/qux' };
      }

      return Promise.resolve(state.device);
    }),
  };

  FakeEventSource.current = undefined;

  const { screen } = await renderWithQuery(
    <>
      <MacLink />
      <ChooseFolder />
    </>
  );

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  await screen.getByRole('button', { name: 'foo' }).click();

  const change = JSON.stringify({
    mac: { ask: false, folder: '/qux', id: 'bar', name: 'baz' },
  });

  await expect
    .poll(() => sent(fetch, 'PATCH').map(([, , body]) => body))
    .toEqual([change, change]);
});
