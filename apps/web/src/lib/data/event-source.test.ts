import { FakeEventSource } from '@/test/helpers';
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
