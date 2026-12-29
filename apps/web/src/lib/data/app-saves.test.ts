import { FakeEventSource } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { followSaves } from './app-saves';

test('apps in a chat share one stream and each hears its own saves', () => {
  vi.stubGlobal('EventSource', FakeEventSource);

  const heard: unknown[] = [];

  const follow = (artifactId: string) =>
    followSaves(1, artifactId, (key) => heard.push([artifactId, key]));

  const stops = [follow('foo')];

  const source = FakeEventSource.current;

  source?.emit('ready', '');
  stops.push(follow('bar'));
  source?.emit('saved', { artifactId: 'bar', key: 'baz' });
  stops[0]?.();

  const closed = [source?.closed];

  stops[1]?.();
  closed.push(source?.closed);

  expect({
    closed,
    heard,
    shared: FakeEventSource.current === source,
    url: String(source?.url).replace(location.origin, ''),
  }).toEqual({
    closed: [false, true],
    heard: [
      ['foo', undefined],
      ['bar', undefined],
      ['bar', 'baz'],
    ],
    shared: true,
    url: '/api/conversations/1/app-events',
  });
});
