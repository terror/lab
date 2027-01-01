import { keepFirstRequest, takeFirstRequest } from '@/lib/data/first-request';
import { landingSamples } from '@/lib/data/samples';
import { renderWithRouter } from '@/test/helpers';
import { expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import { Landing } from './landing';

async function show(path?: string) {
  const onSignIn = vi.fn();

  const { screen } = await renderWithRouter(
    () => (
      <Landing busy={false} onSignIn={onSignIn}>
        {null}
      </Landing>
    ),
    { path }
  );

  return { box: screen.getByLabelText('Message'), onSignIn, screen };
}

test('a request waits for its blank to be filled, and survives leaving the page', async () => {
  const { box, onSignIn, screen } = await show();

  await screen.getByRole('button', { name: /^Dinners we all like/ }).click();
  await userEvent.keyboard('{Enter}');

  expect(onSignIn).not.toHaveBeenCalled();

  await userEvent.keyboard('foo{Enter}');

  expect(onSignIn).toHaveBeenCalledOnce();

  const filled = landingSamples[0]?.prompt.replace('…', 'foo');

  await expect.element(box).toHaveValue(filled);

  await screen.unmount();

  const again = await show();

  await expect.element(again.box).toHaveValue(filled);
});

test('a request is gone after fifteen minutes, on the page and off it', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'clearInterval', 'setInterval'] });

  try {
    const { box } = await show();

    await box.fill('foo');
    vi.advanceTimersByTime(14 * 60_000);
    await expect.element(box).toHaveValue('foo');

    vi.advanceTimersByTime(60_000);
    await expect.element(box).toHaveValue('');

    keepFirstRequest('bar');
    vi.setSystemTime(Date.now() + 15 * 60_000);

    expect(takeFirstRequest()).toBe('');
  } finally {
    vi.useRealTimers();
  }
});

async function boxes(path: string) {
  const { box, screen } = await show(path);

  const { length } = box.elements();

  await screen.unmount();

  return length;
}

test('only home asks for a first request', async () => {
  expect([
    await boxes('/'),
    await boxes('/?error=foo'),
    await boxes('/?people=%5B%22foo%22%5D'),
  ]).toEqual([1, 1, 0]);
});
