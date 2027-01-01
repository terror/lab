import { expect, test } from 'bun:test';

import { ChatTranscript, followChat } from './chat';
import type { Transport } from './stream';

test('a chat says what changed, and ignores what comes before it is known', () => {
  const heard: unknown[] = [];

  const froms: unknown[] = [];

  let say: Parameters<Transport>[0]['message'] | undefined;

  const kept = new ChatTranscript(async () => ({ items: [] }));

  const { reconnect, stop } = followChat(
    kept,
    (from) => {
      froms.push(from);

      return ({ message }) => {
        say = message;

        return () => heard.push('closed');
      };
    },
    {
      onDown: () => heard.push('down'),
      onLive: (live, fresh) => heard.push([live?.run !== undefined, fresh]),
      onPlan: (plan) => heard.push(plan),
      onStatus: (status) => heard.push(status),
      onView: ({ items }) => heard.push(items.length),
    }
  );

  const live = (state: unknown) =>
    say?.('ops', JSON.stringify([['s', ['docs', 'pi.live'], state]]));

  live({ run: {} });
  say?.('status', 'foo');
  say?.('value', '{"conversation":{"id":1},"docs":{},"entries":[]}');
  say?.('status', 'bar');
  live({ run: {} });
  say?.('status', 'baz');
  say?.('plan', '{"steps":[]}');
  live({});
  reconnect();
  stop();

  expect(heard).toEqual([
    0,
    [false, false],
    0,
    [true, true],
    'baz',
    { steps: [] },
    0,
    [false, true],
    'closed',
    'closed',
  ]);

  expect(froms).toHaveLength(2);
});
