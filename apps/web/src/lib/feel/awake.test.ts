import { hide } from '@/test/helpers';
import { expect, test, vi } from 'vitest';
import { renderHook } from 'vitest-browser-react';

import { useAwake } from './awake';

test('the screen stays on only while asked to, also after coming back', async () => {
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

  hide(true);

  await expect.poll(calls).toEqual([1, 1]);

  hide(false);

  await expect.poll(calls).toEqual([2, 1]);

  await rerender(false);

  await expect.poll(calls).toEqual([2, 2]);

  expect([idle, active]).toEqual([
    [0, 0],
    [1, 0],
  ]);
});
