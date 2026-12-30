import {
  FakeEventSource,
  fetchedPaths,
  renderHookWithQuery,
  stubFetch,
} from '@/test/helpers';
import { QueryClient } from '@tanstack/react-query';
import { expect, test, vi } from 'vitest';

import { useConversation } from './conversation-stream';

test('the conversation follows its event stream', async () => {
  vi.stubGlobal('EventSource', FakeEventSource);

  const { act, result, unmount } = await renderHookWithQuery(() =>
    useConversation(1)
  );

  const source = FakeEventSource.current;

  const entry = {
    conversationId: 1,
    data: { text: 'foo' },
    id: 2,
    kind: 'lab.message',
  };

  await act(() => {
    source?.emit('value', {
      conversation: { id: 1 },
      docs: {},
      entries: [entry],
    });
    source?.emit('ops', [['s', ['docs', 'pi.live'], { run: {} }]]);
    source?.emit('status', 'bar');
  });

  const running = {
    live: result.current.view?.docs['pi.live'],
    run: result.current.pulse.run,
  };

  await act(() => {
    source?.emit('ops', [['s', ['docs', 'pi.live'], {}]]);
  });

  await unmount();

  expect({
    items: result.current.view?.items.map((item) =>
      item.kind === 'entry' ? item.entry.id : item.kind
    ),
    run: result.current.pulse.run,
    running,
    source: { closed: source?.closed, url: String(source?.url) },
  }).toEqual({
    items: [2],
    run: { began: expect.any(Number), fresh: true, kind: 'idle' },
    running: {
      live: { run: {} },
      run: {
        began: expect.any(Number),
        fresh: true,
        kind: 'running',
        status: 'bar',
      },
    },
    source: {
      closed: true,
      url: `${window.location.origin}/api/conversations/1/events`,
    },
  });
});

test('a status that arrives after the run ends is dropped', async () => {
  vi.stubGlobal('EventSource', FakeEventSource);

  const { act, result, unmount } = await renderHookWithQuery(() =>
    useConversation(1)
  );

  const source = FakeEventSource.current;

  await act(() => {
    source?.emit('value', { conversation: { id: 1 }, docs: {}, entries: [] });
    source?.emit('status', 'foo');
    source?.emit('ops', [['s', ['docs', 'pi.live'], { run: {} }]]);
  });

  await unmount();

  expect(result.current.pulse.run).toEqual({
    began: expect.any(Number),
    fresh: true,
    kind: 'running',
  });
});

test('a status does not carry over to the run that follows', async () => {
  vi.stubGlobal('EventSource', FakeEventSource);

  const { act, result, unmount } = await renderHookWithQuery(() =>
    useConversation(1)
  );

  const source = FakeEventSource.current;

  await act(() => {
    source?.emit('value', {
      conversation: { id: 1 },
      docs: { 'pi.live': { run: { inputs: [7] } } },
      entries: [],
    });
    source?.emit('status', 'foo');
  });

  const first = result.current.pulse.run;

  await act(() => {
    source?.emit('ops', [['s', ['docs', 'pi.live'], { run: { inputs: [8] } }]]);
  });

  await unmount();

  const run = { began: expect.any(Number), kind: 'running' };

  expect([first, result.current.pulse.run]).toEqual([
    { ...run, fresh: false, id: 7, status: 'foo' },
    { ...run, fresh: true, id: 8 },
  ]);
});

test('the stream stamps when each run was seen starting, when it last spoke and whether it is still connected', async ({
  onTestFinished,
}) => {
  vi.stubGlobal('EventSource', FakeEventSource);
  vi.useFakeTimers({ toFake: ['Date'] });

  onTestFinished(() => {
    vi.useRealTimers();
  });

  vi.setSystemTime(1_000);

  const { act, result, unmount } = await renderHookWithQuery(() =>
    useConversation(1)
  );

  const source = FakeEventSource.current;

  const pulses = [];

  for (const [type, data] of [
    [
      'value',
      {
        conversation: { id: 1 },
        docs: { 'pi.live': { run: {} } },
        entries: [],
      },
    ],
    ['ops', [['s', ['docs', 'pi.live'], { run: {}, tools: [] }]]],
    ['error', ''],
    ['ops', [['s', ['docs', 'pi.inbox'], { items: [] }]]],
    ['ops', [['s', ['docs', 'pi.live'], {}]]],
    ['ops', [['s', ['docs', 'pi.live'], { run: { inputs: [7] } }]]],
    ['ops', [['s', ['docs', 'pi.live'], { run: { inputs: [] } }]]],
    ['ops', [['s', ['docs', 'pi.live'], { run: { inputs: [8] } }]]],
  ] as const) {
    await act(() => source?.emit(type, data));

    pulses.push(result.current.pulse);

    vi.setSystemTime(Date.now() + 1_000);
  }

  await unmount();

  const first = { began: 1_000, fresh: false, kind: 'running' };
  const second = { began: 6_000, fresh: true, id: 7, kind: 'running' };

  expect(pulses).toEqual([
    { at: 1_000, open: true, run: first },
    { at: 2_000, open: true, run: first },
    { at: 2_000, open: false, run: first },
    { at: 2_000, open: false, run: first },
    {
      at: 5_000,
      open: true,
      run: { began: 5_000, fresh: true, kind: 'idle' },
    },
    { at: 6_000, open: true, run: second },
    { at: 7_000, open: true, run: second },
    { at: 8_000, open: true, run: { ...second, began: 8_000, id: 8 } },
  ]);
});

test('a subagent’s transcript streams and pages through its chat', async () => {
  vi.stubGlobal('EventSource', FakeEventSource);

  const fetch = stubFetch(() =>
    Response.json({
      items: [
        {
          conversationId: 2,
          data: { text: 'foo' },
          id: 3,
          kind: 'lab.message',
        },
      ],
      next: {},
    })
  );

  const { act, result, unmount } = await renderHookWithQuery(() =>
    useConversation(1, 2)
  );

  const source = FakeEventSource.current;

  await act(() => {
    source?.emit('value', {
      before: 4,
      conversation: { id: 2 },
      docs: {},
      entries: [],
    });
  });

  await act(() => result.current.loadEarlier((update) => update()));

  await unmount();

  expect({
    fetched: fetchedPaths(fetch),
    items: result.current.view?.items.map((item) =>
      item.kind === 'entry' ? item.entry.id : item.kind
    ),
    url: String(source?.url),
  }).toEqual({
    fetched: [
      '/api/conversations/1/subagents/2/entries?limit=50&maxEntryId=4&order=descending',
    ],
    items: ['earlier', 3],
    url: `${window.location.origin}/api/conversations/1/subagents/2/events`,
  });
});

test('a refused stream opens again after a wait, or as soon as the network returns', async ({
  onTestFinished,
}) => {
  vi.stubGlobal('EventSource', FakeEventSource);
  vi.useFakeTimers({ toFake: ['clearTimeout', 'setTimeout'] });

  onTestFinished(() => {
    vi.useRealTimers();
  });

  const { act, result, unmount } = await renderHookWithQuery(() =>
    useConversation(1)
  );

  const sources = [FakeEventSource.current];

  const refuse = (then: () => unknown) =>
    act(() => {
      FakeEventSource.current?.refuse();
      then();
      sources.push(FakeEventSource.current);
    });

  await refuse(() => vi.advanceTimersByTime(999));
  await act(() => vi.advanceTimersByTime(1));

  sources.push(FakeEventSource.current);

  await refuse(() => vi.advanceTimersByTime(1_999));
  await act(() => {
    window.dispatchEvent(new Event('online'));
  });

  sources.push(FakeEventSource.current);

  const down = result.current.pulse.open;

  await act(() => {
    FakeEventSource.current?.emit('value', {
      conversation: { id: 1 },
      docs: {},
      entries: [],
    });
  });

  await refuse(() => vi.advanceTimersByTime(1_000));

  await unmount();

  expect({
    closed: FakeEventSource.current?.closed,
    down,
    opened: sources.map((source) => [...new Set(sources)].indexOf(source)),
  }).toEqual({ closed: true, down: false, opened: [0, 0, 1, 1, 2, 3] });
});

test('a chat you come back to shows what it had, then what it missed', async () => {
  vi.stubGlobal('EventSource', FakeEventSource);

  const client = new QueryClient();

  const seen: (number | string)[][] = [];

  for (const ids of [[1], [1, 2]]) {
    const { act, result, unmount } = await renderHookWithQuery(
      () => useConversation(1),
      client
    );

    const items = () =>
      seen.push(
        (result.current.view?.items ?? []).map((item) =>
          item.kind === 'entry' ? item.entry.id : item.kind
        )
      );

    items();

    await act(() =>
      FakeEventSource.current?.emit('value', {
        conversation: { id: 1 },
        docs: {},
        entries: ids.map((id) => ({
          conversationId: 1,
          data: { text: 'foo' },
          id,
          kind: 'lab.message',
        })),
      })
    );

    items();

    await unmount();
  }

  expect(seen).toEqual([[], [1], [1], [1, 2]]);
});

test('a stream that opens again asks for what came after the newest entry it has', async ({
  onTestFinished,
}) => {
  vi.stubGlobal('EventSource', FakeEventSource);
  vi.useFakeTimers({ toFake: ['clearTimeout', 'setTimeout'] });

  onTestFinished(() => {
    vi.useRealTimers();
  });

  const { act, result, unmount } = await renderHookWithQuery(() =>
    useConversation(1)
  );

  const seen = [];

  for (const { before, ids } of [
    { ids: [2, 3] },
    { before: 3, ids: [4] },
    { before: 60, ids: [61, 62] },
    { before: 62, ids: [] },
  ]) {
    await act(() =>
      FakeEventSource.current?.emit('value', {
        before,
        conversation: { id: 1 },
        docs: {},
        entries: ids.map((id) => ({
          conversationId: 1,
          data: { text: 'foo' },
          id,
          kind: 'lab.message',
        })),
      })
    );

    seen.push({
      from: new URL(FakeEventSource.current?.url ?? '').search,
      items: result.current.view?.items.map((item) =>
        item.kind === 'entry' ? item.entry.id : item
      ),
    });

    await act(() => {
      FakeEventSource.current?.refuse();
      vi.advanceTimersByTime(1_000);
    });
  }

  await unmount();

  const gap = { after: 4, kind: 'gap', upTo: 61 };

  expect(seen).toEqual([
    { from: '', items: [2, 3] },
    { from: '?from=4', items: [2, 3, 4] },
    { from: '?from=5', items: [2, 3, 4, gap, 61, 62] },
    { from: '?from=63', items: [2, 3, 4, gap, 61, 62] },
  ]);
});
