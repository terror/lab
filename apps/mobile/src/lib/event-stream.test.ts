import { afterEach, beforeEach, expect, jest, test } from 'bun:test';

import { type Listeners, followEvents } from './event-stream';

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

function connection() {
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();

  const writer = writable.getWriter();

  return {
    end: () => writer.close(),
    response: new Response(readable),
    say: (text: string) => writer.write(new TextEncoder().encode(text)),
  };
}

async function settle() {
  for (let turn = 0; turn < 50; turn += 1) {
    await Promise.resolve();
  }
}

function follow(responses: (() => Promise<Response>)[]) {
  const heard: unknown[] = [];

  const signals: AbortSignal[] = [];

  const listeners: Listeners = {
    ops: (ops) => heard.push(['ops', ops]),
    status: (status) => heard.push(['status', status]),
    value: (value) => heard.push(['value', value]),
  };

  const stop = followEvents(
    async (signal) => {
      signals.push(signal);

      return (responses.shift() ?? (() => new Promise(() => {})))();
    },
    listeners,
    {
      onDown: () => heard.push('down'),
      onRefused: (status) => heard.push(status),
    }
  );

  return { heard, signals, stop };
}

const fail = () => Promise.reject(new Error('foo'));

test('events arrive whole however the network splits them', async () => {
  const { end, response, say } = connection();

  const { heard, signals } = follow([async () => response]);

  void say('event: value\ndata: {"foo":"b');
  void say('ar"}\n\nevent: status\ndata: Reading\n\n: ping\n\nevent: pl');
  void say('an\ndata: {}\n\nevent: ops\ndata: []\n\n');
  await settle();

  expect(heard).toEqual([
    ['value', { foo: 'bar' }],
    ['status', 'Reading'],
    ['ops', []],
  ]);

  void end();
  await settle();
  expect(heard.at(-1)).toBe('down');

  jest.advanceTimersByTime(1_000);
  expect(signals).toHaveLength(2);
});

test('retries wait longer each time, until the chat is left', async () => {
  const { signals, stop } = follow([fail, fail, fail]);

  await settle();
  jest.advanceTimersByTime(1_000);
  await settle();
  jest.advanceTimersByTime(1_999);
  expect(signals).toHaveLength(2);
  jest.advanceTimersByTime(1);
  expect(signals).toHaveLength(3);

  stop();
  expect(signals[2]?.aborted).toBe(true);
  await settle();
  jest.advanceTimersByTime(60_000);
  expect(signals).toHaveLength(3);
});

test('a silent connection is replaced', async () => {
  const { response } = connection();

  const { signals } = follow([async () => response]);

  await settle();
  jest.advanceTimersByTime(60_000);
  expect(signals[0]?.aborted).toBe(true);
});

test('a refused chat is not asked for again', async () => {
  const { heard, signals } = follow([
    async () => new Response(undefined, { status: 404 }),
  ]);

  await settle();
  jest.advanceTimersByTime(60_000);

  expect(heard).toEqual([404]);
  expect(signals).toHaveLength(1);
});
