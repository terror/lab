import { FakeEventSource, hide } from '@/test/helpers';
import { expect, onTestFinished, test, vi } from 'vitest';

import { followEvents } from './event-source';

test('an event that can’t be handled opens the stream again, waiting longer until one is', () => {
  vi.stubGlobal('EventSource', FakeEventSource);
  vi.useFakeTimers({ toFake: ['clearTimeout', 'setTimeout'] });

  onTestFinished(() => {
    vi.useRealTimers();
  });

  const reported = vi
    .spyOn(window, 'reportError')
    .mockImplementation(() => undefined);

  const handled: unknown[] = [];
  const onDown = vi.fn<() => void>();

  const unfollow = followEvents<{ bar: string; foo: string[] }>(
    () => '/foo',
    {
      json: { foo: (value) => handled.push(value.map((item) => item.trim())) },
      text: { bar: (text) => handled.push(text) },
    },
    onDown
  );

  const waits = ['["foo', '[1]', '["baz"]', '["foo'].map((data) => {
    const source = FakeEventSource.current;

    source?.emit('foo', data);

    const { closed } = source ?? {};

    vi.advanceTimersByTime(1_000);

    const soon = FakeEventSource.current !== source;

    vi.advanceTimersByTime(1_000);

    return { closed, later: FakeEventSource.current !== source, soon };
  });

  FakeEventSource.current?.emit('bar', '"qux');

  unfollow();

  expect({
    down: onDown.mock.calls.length,
    handled,
    reported: reported.mock.calls.length,
    waits,
  }).toEqual({
    down: 3,
    handled: [['baz'], '"qux'],
    reported: 3,
    waits: [
      { closed: true, later: true, soon: true },
      { closed: true, later: true, soon: false },
      { closed: false, later: false, soon: false },
      { closed: true, later: true, soon: true },
    ],
  });
});

test('a stream that gives a longest time away opens again after it', () => {
  vi.stubGlobal('EventSource', FakeEventSource);
  vi.useFakeTimers({ toFake: ['Date'] });

  onTestFinished(() => {
    hide(false);
    vi.useRealTimers();
  });

  const cases = [
    { away: 1001, longestAway: undefined },
    { away: 1000, longestAway: 1000 },
    { away: 1001, longestAway: 1000 },
  ];

  const reopened = cases.map(({ away, longestAway }) => {
    const unfollow = followEvents<{ foo: string }>(
      () => '/foo',
      { json: {}, text: { foo: vi.fn<(text: string) => void>() } },
      vi.fn<() => void>(),
      longestAway
    );

    const source = FakeEventSource.current;

    hide(true);
    vi.setSystemTime(Date.now() + away);
    hide(false);

    const again = FakeEventSource.current !== source;

    unfollow();

    return again;
  });

  expect(reopened).toEqual([false, false, true]);
});
