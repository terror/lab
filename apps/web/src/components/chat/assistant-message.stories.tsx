import type { Part } from '@/lib/chat/parts';
import { ToolConversation } from '@/lib/chat/tool-history';
import { running, savedReply, streamingReply } from '@/test/replies';
import { useEffect, useState } from 'react';
import { expect, waitFor } from 'storybook/test';

import preview from '../../../.storybook/preview';
import { themes } from '../../../.storybook/themes';
import { useTicks } from '../../../.storybook/ticks';
import { AssistantMessage } from './assistant-message';

const answer = `Here is a **three day** plan.

1. Day one: Eastern hills, \`Kodai-ji\` at opening.
2. Day two: Kitayama and the moss garden at \`Shisen-do\`.

\`\`\`ts
const days = ['higashiyama', 'kitayama', 'arashiyama'];
\`\`\``;

const meta = preview.meta({
  component: AssistantMessage,
  args: {
    progress: new Map(),
    results: new Map(),
  },
  parameters: { layout: 'padded' },
  tags: ['autodocs'],
  title: 'Patterns/Assistant message',
});

export const Answer = meta.story({
  args: { latest: true, row: savedReply([{ text: answer, type: 'text' }]) },
  play: async ({ canvasElement }) => {
    await waitFor(
      () =>
        expect(
          new Set(
            [...canvasElement.querySelectorAll('pre span')].map(
              (word) => getComputedStyle(word).color
            )
          ).size
        ).toBeGreaterThan(2),
      { timeout: 10_000 }
    );
  },
});

export const Streaming = meta.story({
  args: {
    row: streamingReply([
      { text: 'Here is a **three day** plan for', type: 'text' },
    ]),
  },
});

export const ToolCall = meta.story({
  args: {
    results: new Map([
      ['call-1', { output: 'Open 9:00 to 17:00', status: 'done' }],
    ]),
    row: savedReply([
      { text: 'Let me check the opening hours.', type: 'text' },
      {
        arguments: { url: 'https://example.com' },
        id: 'call-1',
        name: 'fetch_page',
        type: 'toolCall',
      },
    ]),
  },
});

export const LongRunningStep = meta.story({
  args: {
    live: running(),
    row: streamingReply([
      {
        arguments: { command: 'foo '.repeat(100) },
        id: 'call-1',
        name: 'sandbox_exec',
        type: 'toolCall',
      },
    ]),
  },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.scrollWidth).toBe(canvasElement.clientWidth);
  },
});

const reply =
  'Graça sits high on one of Lisbon’s hills, so the cafés up there stay calm even at weekends. Two are worth the climb: the kiosk under the pines beside the miradouro, and a small bookish bar a street back from the tram line.';

function Reply() {
  const words = reply.split(' ');
  const [count, setCount] = useState(0);

  const streaming = count < words.length;

  useEffect(() => {
    if (!streaming) {
      return undefined;
    }

    const timer = setInterval(() => setCount((current) => current + 1), 70);

    return () => clearInterval(timer);
  }, [streaming]);

  const parts: Part[] = [
    { text: words.slice(0, count).join(' '), type: 'text' },
  ];

  return (
    <AssistantMessage
      progress={new Map()}
      results={new Map()}
      row={streaming ? streamingReply(parts) : savedReply(parts)}
    />
  );
}

export const StreamingReply = meta.story({
  decorators: [themes],
  render: () => <Reply />,
});

const steps = [
  'Reading package.json',
  'Running bun install',
  'Searching for “status”',
  'Reading status.ts',
  'Running the tests',
  'Comparing timings',
];

function RapidActivity() {
  const step = useTicks(150);

  return (
    <AssistantMessage
      live={running({ activity: steps[step % steps.length], kind: 'thinking' })}
      progress={new Map()}
      results={new Map()}
      row={streamingReply([])}
    />
  );
}

export const RapidSteps = meta.story({ render: () => <RapidActivity /> });

function Waiting() {
  const [clock] = useState(() => ({
    at: Date.now(),
    linked: true,
    start: Date.now(),
    waited: 0,
  }));

  return (
    <AssistantMessage
      live={{ clock, step: { kind: 'thinking' } }}
      progress={new Map()}
      results={new Map()}
      row={streamingReply([])}
    />
  );
}

export const LongWait = meta.story({
  decorators: [themes],
  render: () => <Waiting />,
});

const searches = [
  {
    arguments: { query: 'quiet Lisbon neighbourhoods' },
    id: 'call-1',
    name: 'web_search',
    type: 'toolCall',
  },
  {
    arguments: { url: 'https://example.com' },
    id: 'call-2',
    name: 'web_fetch',
    type: 'toolCall',
  },
  {
    arguments: { query: 'tram lines' },
    id: 'call-3',
    name: 'chat_search',
    type: 'toolCall',
  },
] as const;

function Steps() {
  const step = useTicks(1_200);

  const phase = step % 7;

  const replying = phase >= 4;

  return (
    <AssistantMessage
      key={Math.floor(step / 7)}
      live={running()}
      progress={new Map()}
      results={
        new Map(
          searches
            .slice(0, phase)
            .map(({ id }) => [id, { output: '', status: 'done' } as const])
        )
      }
      row={streamingReply(
        [
          ...searches.slice(0, Math.min(phase + 1, searches.length)),
          ...(replying
            ? [
                {
                  text: 'Príncipe Real is the quietest.',
                  type: 'text',
                } as const,
              ]
            : []),
        ],
        { end: 9_000, start: 0 }
      )}
    />
  );
}

export const LiveSteps = meta.story({
  decorators: [themes],
  render: () => <Steps />,
});

const turns = [
  { seconds: 4, steps: 1 },
  { seconds: 38, steps: 3 },
  { seconds: 372, steps: 3 },
];

function Finishes() {
  const step = useTicks(2_400);

  const turn = turns[Math.floor(step / 2) % turns.length] ?? turns[0];

  const working = step % 2 === 0;

  const calls = searches.slice(0, turn?.steps);

  const parts: Part[] = [
    ...calls,
    { text: 'Príncipe Real is the quietest.', type: 'text' },
  ];

  const span = { end: (turn?.seconds ?? 0) * 1_000, start: 0 };

  return (
    <AssistantMessage
      key={Math.floor(step / 2)}
      latest={!working}
      live={working ? running() : undefined}
      progress={new Map()}
      results={
        new Map(
          calls.map(({ id }) => [id, { output: '', status: 'done' } as const])
        )
      }
      row={working ? streamingReply(parts, span) : savedReply(parts, { span })}
    />
  );
}

export const Finishing = meta.story({
  decorators: [themes],
  render: () => <Finishes />,
});

const asks = [
  { decision: undefined, id: 'a', until: 9.5 },
  { decision: 'approved', id: 'a', until: 12 },
  { decision: undefined, id: 'b', until: 15 },
  { decision: 'denied', id: 'b', until: 18 },
] as const;

function Asks() {
  const tick = useTicks(500);

  const round = Math.floor(tick / 36);

  const ask = asks.find(({ until }) => (tick % 36) / 2 < until) ?? asks[0];

  const id = `${round}-${ask.id}`;

  const details = {
    approval: {
      action: 'Schedule “Monday motivation”',
      decision: ask.decision,
      summary: ['Every Monday at 9:00'],
    },
  };

  return (
    <ToolConversation value={1}>
      <AssistantMessage
        key={id}
        live={running()}
        progress={new Map([[id, { details, output: '', status: 'running' }]])}
        results={
          new Map(
            ask.decision === 'denied'
              ? [[id, { details, output: '', status: 'done' } as const]]
              : []
          )
        }
        row={streamingReply([
          { arguments: {}, id, name: 'schedule_create', type: 'toolCall' },
        ])}
      />
    </ToolConversation>
  );
}

export const Asking = meta.story({
  decorators: [themes],
  render: () => <Asks />,
});

const tries = [
  { key: 'a', state: 'working', until: 2 },
  { key: 'a', state: 'worked', until: 4 },
  { key: 'a', state: 'working', until: 6 },
  { key: 'a', state: 'failed', until: 9.5 },
  { key: 'a', state: 'retrying', until: 10.5 },
  { key: 'b', state: 'working', until: 12.5 },
  { key: 'b', state: 'failed', until: 16 },
] as const;

const outcomes = {
  failed: { failure: 'model_error', retrying: false, working: false },
  retrying: { failure: 'model_error', retrying: true, working: false },
  worked: { failure: undefined, retrying: false, working: false },
  working: { failure: undefined, retrying: false, working: true },
} as const;

const settled: Part[] = [
  { text: 'Príncipe Real is the quietest.', type: 'text' },
];

function Tries() {
  const tick = useTicks(500);

  const attempt =
    tries.find(({ until }) => (tick % 32) / 2 < until) ?? tries[0];

  const { failure, retrying, working } = outcomes[attempt.state];

  return (
    <AssistantMessage
      key={`${Math.floor(tick / 32)}-${attempt.key}`}
      failure={failure}
      latest={!working}
      live={working ? running() : undefined}
      onBranch={failure && !retrying ? () => undefined : undefined}
      progress={new Map()}
      results={new Map()}
      retrying={retrying}
      row={working ? streamingReply(settled) : savedReply(settled)}
    />
  );
}

export const Failing = meta.story({
  decorators: [themes],
  render: () => <Tries />,
});
