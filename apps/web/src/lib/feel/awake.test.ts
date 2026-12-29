import { expect, test, vi } from 'vitest';
import { renderHook } from 'vitest-browser-react';

import { useAwake } from './awake';

test('the screen stays on only while asked to', async () => {
  const release = vi.fn();

  const request = vi.spyOn(navigator.wakeLock, 'request').mockResolvedValue(
    Object.assign(new EventTarget(), {
      onrelease: null,
      release,
      released: false,
      type: 'screen' as const,
    })
  );

  const { rerender } = await renderHook((active?: boolean) =>
    useAwake(active ?? false)
  );

  const calls = () => [request.mock.calls.length, release.mock.calls.length];

  const idle = calls();

  await rerender(true);

  const active = calls();

  await rerender(false);

  await expect.poll(calls).toEqual([1, 1]);

  expect([idle, active]).toEqual([
    [0, 0],
    [1, 0],
  ]);
});
