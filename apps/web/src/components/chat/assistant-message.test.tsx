import type { LiveRun } from '@/components/chat/run-phase';
import { ToolConversation } from '@/lib/chat/tool-history';
import type { ToolResult } from '@/lib/chat/tool-results';
import { renderWithQuery, stubFetch, stubPreferences } from '@/test/helpers';
import { running, savedReply, streamingReply } from '@/test/replies';
import { QueryClient } from '@tanstack/react-query';
import { expect, test, vi } from 'vitest';
import '@/index.css';

import { AssistantMessage } from './assistant-message';

const parts = [
  {
    arguments: { query: 'foo' },
    id: 'a',
    name: 'web_search',
    type: 'toolCall',
  },
  { text: 'bar', type: 'text' },
  {
    arguments: { url: 'https://foo.com' },
    id: 'b',
    name: 'web_fetch',
    type: 'toolCall',
  },
  { text: 'baz', type: 'text' },
] as const;

const results = new Map<string, ToolResult>([
  ['a', { output: 'foo', status: 'done' }],
  ['b', { output: 'bar', status: 'failed' }],
]);

test('a finished turn folds only its steps behind how long it worked', async () => {
  stubPreferences();

  const { screen } = await renderWithQuery(
    <AssistantMessage
      progress={new Map()}
      results={results}
      row={savedReply(parts, { span: { end: 151_000, start: 0 } })}
    />
  );

  const fold = screen.getByRole('button', { name: 'Worked for 2m 31s' });

  await expect.element(fold).toHaveAttribute('aria-expanded', 'false');

  expect(
    screen.container.querySelector('[data-slot=run-line-row]')?.textContent
  ).toBe('Worked for 2m 31s');

  await expect.element(screen.getByText('bar')).toBeVisible();
  await expect.element(screen.getByText('baz')).toBeVisible();
  await expect
    .element(screen.getByText('Couldn’t read a page'))
    .not.toBeInTheDocument();

  await fold.click();

  await expect.element(screen.getByText('Couldn’t read a page')).toBeVisible();
});

test('a scheduled task’s answer also folds its notes and plan behind how long it worked', async () => {
  stubPreferences();

  const { screen } = await renderWithQuery(
    <ToolConversation value={1}>
      <AssistantMessage
        plan={{ editable: false, steps: [{ status: 'done', text: 'qux' }] }}
        progress={new Map()}
        results={results}
        row={savedReply(parts, { span: { end: 151_000, start: 0 } })}
        task
      />
    </ToolConversation>
  );

  await expect.element(screen.getByText('baz')).toBeVisible();
  await expect.element(screen.getByText('bar')).not.toBeInTheDocument();
  await expect.element(screen.getByText('qux')).not.toBeInTheDocument();

  await screen.getByRole('button', { name: 'Worked for 2m 31s' }).click();

  await expect.element(screen.getByText('bar')).toBeVisible();
  await expect.element(screen.getByText('qux')).toBeVisible();
});

test('a running turn says what it is doing on one line and keeps its steps folded', async () => {
  stubPreferences();

  const { screen } = await renderWithQuery(
    <AssistantMessage
      live={running()}
      progress={new Map()}
      results={new Map([['a', { output: 'foo', status: 'done' }]])}
      row={streamingReply(parts.slice(0, 3))}
    />
  );

  await expect.element(screen.getByText('Reading a page')).toBeVisible();
  await expect.element(screen.getByRole('status')).toHaveTextContent('Working');
  await expect.element(screen.getByText('bar')).toBeVisible();

  expect(
    screen.container.querySelectorAll('[data-slot=trace-line]')
  ).toHaveLength(0);
});

test('a pending question waits for an answer instead of working', async () => {
  const { screen } = await renderWithQuery(
    <AssistantMessage
      live={running()}
      progress={new Map()}
      results={new Map()}
      row={streamingReply([
        {
          arguments: { options: ['foo'], question: 'bar' },
          id: 'a',
          name: 'ask_user',
          type: 'toolCall',
        },
      ])}
    />
  );

  await expect
    .element(screen.getByRole('status'))
    .toHaveTextContent('Waiting for your answer');
});

test('a stopped question or approval can no longer be answered', async () => {
  const { screen } = await renderWithQuery(
    <ToolConversation value={7}>
      <AssistantMessage
        progress={new Map()}
        results={
          new Map([
            [
              'a',
              {
                details: { options: ['foo'], question: 'bar' },
                output: '',
                status: 'stopped',
              },
            ],
            [
              'b',
              {
                details: { approval: { action: 'baz', summary: ['qux'] } },
                output: '',
                status: 'stopped',
              },
            ],
          ])
        }
        row={savedReply([
          {
            arguments: { options: ['foo'], question: 'bar' },
            id: 'a',
            name: 'ask_user',
            type: 'toolCall',
          },
          { arguments: {}, id: 'b', name: 'trash_purge', type: 'toolCall' },
        ])}
      />
    </ToolConversation>
  );

  await expect
    .element(screen.getByRole('button', { name: 'foo' }))
    .toBeDisabled();
  await expect
    .element(screen.getByRole('button', { name: 'Approve' }))
    .toBeDisabled();
  await expect
    .element(screen.getByRole('button', { name: 'Deny' }))
    .toBeDisabled();
});

function turn(finished: readonly string[]) {
  return (
    <AssistantMessage
      live={running()}
      progress={new Map()}
      results={
        new Map(
          finished.map((id) => [id, { output: '', status: 'done' } as const])
        )
      }
      row={streamingReply(parts.slice(0, 3))}
    />
  );
}

function verb(container: HTMLElement) {
  const shown = container.querySelector('[data-slot=run-line-verb]');

  return [shown?.textContent, shown?.getAttribute('data-tick')];
}

test('the verb flips to the past tense, ticked, when its step settles while the chat is open', async () => {
  stubPreferences();

  const opened = await renderWithQuery(turn(['a']));

  const before = verb(opened.screen.container);

  await opened.screen.unmount();

  const watched = await renderWithQuery(turn([]));

  await watched.screen.rerender(turn(['a']));

  await expect
    .poll(() => verb(watched.screen.container))
    .toEqual(['Searched the web for “foo”', 'true']);

  await expect
    .poll(() => verb(watched.screen.container))
    .toEqual(['Reading a page', null]);

  expect(before).toEqual(['Reading a page', null]);
});

test('a turn between steps says it is thinking', async () => {
  stubPreferences();

  const { screen } = await renderWithQuery(turn(['a', 'b']));

  await expect.element(screen.getByText('Thinking').first()).toBeVisible();
  await expect
    .element(screen.getByRole('status'))
    .toHaveTextContent('Thinking');
});

test('a turn that is writing its reply says so on the same line', async () => {
  stubPreferences();

  const { screen } = await renderWithQuery(
    <AssistantMessage
      live={running()}
      progress={new Map()}
      results={results}
      row={streamingReply(parts, { end: 5_000, start: 0 })}
    />
  );

  await expect.element(screen.getByRole('status')).toHaveTextContent('Writing');

  expect(
    screen.container.querySelector('[data-slot=run-line-verb]')?.textContent
  ).toBe('Writing');
});

test('time spent waiting for an answer is not counted as work', async () => {
  stubPreferences();

  const { screen } = await renderWithQuery(
    <AssistantMessage
      progress={new Map()}
      results={
        new Map<string, ToolResult>([
          [
            'a',
            {
              output: 'foo',
              span: { end: 61_000, start: 1_000 },
              status: 'done',
            },
          ],
        ])
      }
      row={savedReply(
        [
          {
            arguments: { options: ['foo', 'bar'], question: 'baz' },
            id: 'a',
            name: 'ask_user',
            type: 'toolCall',
          },
          parts[0],
          { text: 'qux', type: 'text' },
        ],
        { span: { end: 65_000, start: 0 } }
      )}
    />
  );

  await expect.element(screen.getByText('Worked for 5s')).toBeVisible();
});

test('unfinished actions settle as stopped once the turn ends', async () => {
  stubPreferences();

  const { screen } = await renderWithQuery(
    <AssistantMessage
      progress={new Map()}
      results={new Map([['b', { output: '', status: 'stopped' }]])}
      row={savedReply(parts.slice(0, 3), { span: { end: 5_000, start: 0 } })}
    />
  );

  await screen.getByRole('button', { name: 'Worked for 5s' }).click();

  expect(
    [...screen.container.querySelectorAll('[data-slot=trace-line]')].map(
      (line) => [line.getAttribute('data-status'), line.textContent]
    )
  ).toEqual([
    ['pending', 'Searching the web for “foo”· Stopped'],
    ['pending', 'Reading a page· Stopped'],
  ]);
});

function reply(working: boolean, hop?: 'proud') {
  const span = { end: 151_000, start: 0 };

  return (
    <AssistantMessage
      hop={hop}
      live={working ? running() : undefined}
      progress={new Map()}
      results={results}
      row={working ? streamingReply(parts, span) : savedReply(parts, { span })}
    />
  );
}

test('a finished turn’s mark plays the hop it is handed and otherwise rests', async () => {
  stubPreferences();

  const { screen } = await renderWithQuery(reply(false));

  const mark = () =>
    screen.container
      .querySelector('[data-slot=live-mark]')
      ?.getAttribute('data-state');

  const rest = mark();

  await screen.rerender(reply(false, 'proud'));

  expect([rest, mark()]).toEqual(['idle', 'proud']);
});

test('a running turn’s mark shows the kind of work it is doing', async () => {
  stubPreferences();

  const { screen } = await renderWithQuery(turn([]));

  const mark = () =>
    screen.container
      .querySelector('[data-slot=live-mark]')
      ?.getAttribute('data-state');

  const searching = mark();

  await screen.rerender(reply(true));

  expect([searching, mark()]).toEqual(['searching', 'writing']);
});

function approval(decision?: 'approved') {
  return (
    <AssistantMessage
      live={running()}
      progress={
        new Map([
          [
            'a',
            {
              details: { approval: { action: 'foo', decision, summary: [] } },
              output: '',
              status: 'running',
            },
          ],
        ])
      }
      results={new Map()}
      row={streamingReply([
        { arguments: {}, id: 'a', name: 'trash_purge', type: 'toolCall' },
      ])}
    />
  );
}

test('a pending approval clears its throat once, then swallows the answer', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

  const { screen } = await renderWithQuery(approval());

  const mark = () =>
    screen.container
      .querySelector('[data-slot=live-mark]')
      ?.getAttribute('data-state');

  const seen = [mark()];

  vi.advanceTimersByTime(8_000);

  await screen.rerender(approval());

  seen.push(mark());

  await screen.rerender(approval('approved'));

  seen.push(mark());

  vi.advanceTimersByTime(640);

  await screen.rerender(approval('approved'));

  seen.push(mark());

  expect(seen).toEqual(['waiting', 'ahem', 'gulp', 'thinking']);
});

const attempts = {
  failed: { failure: 'model_error', retrying: false },
  retrying: { failure: 'model_error', retrying: true },
} as const;

function attempt(state: keyof typeof attempts, slip = false) {
  return (
    <AssistantMessage
      {...attempts[state]}
      latest
      progress={new Map()}
      results={results}
      row={savedReply(parts, { span: { end: 5_000, start: 0 } })}
      slip={slip}
    />
  );
}

function failureMark() {
  return document
    .querySelector('[role=alert] [data-slot=live-mark]')
    ?.getAttribute('data-state');
}

test('a failed reply slips when told to, mends on Retry, and holds still if the retry never starts', async () => {
  stubPreferences();

  const { screen } = await renderWithQuery(attempt('failed'));

  const seen = [failureMark()];

  for (const state of ['failed', 'retrying', 'failed'] as const) {
    await screen.rerender(attempt(state, true));

    seen.push(failureMark());
  }

  expect(seen).toEqual(['broken', 'error', 'recover', 'broken']);
});

async function spin(failure: 'aborted' | 'model_error') {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const { screen } = await renderWithQuery(
    <AssistantMessage
      failure={failure}
      latest
      onBranch={() => undefined}
      progress={new Map()}
      results={new Map()}
      row={savedReply([{ text: 'foo', type: 'text' }])}
    />
  );

  const retry = screen.getByRole('button', { name: 'Retry' });

  await retry.click();

  if (failure === 'aborted') {
    await screen.getByRole('menuitem', { name: 'Try again' }).click();
    await expect.element(retry).toBeVisible();
  }

  const icon = retry.element().querySelector('svg');

  const name = icon && getComputedStyle(icon).animationName;

  await screen.unmount();

  return name;
}

test('Retry spins on a stopped reply but leaves a failed one to its mended mark', async () => {
  expect([await spin('aborted'), await spin('model_error')]).toEqual([
    'retry',
    'none',
  ]);
});

async function lowBalance(admin: boolean, provider: string) {
  const client = new QueryClient();

  client.setQueryData(['profile'], { admin });

  const { screen } = await renderWithQuery(
    <AssistantMessage
      failure='low_balance'
      progress={new Map()}
      results={new Map()}
      row={savedReply([], { model: { id: 'foo', provider } })}
    />,
    client
  );

  const text = screen.getByRole('alert').element().textContent;

  await screen.unmount();

  return text;
}

test('only an admin low on OpenRouter credits is told where to add them', async () => {
  stubPreferences();

  const title =
    'Couldn’t answer because the balance with the provider is too low';

  expect([
    await lowBalance(true, 'openrouter'),
    await lowBalance(false, 'openrouter'),
    await lowBalance(true, 'foo'),
  ]).toEqual([`${title} · Add OpenRouter credits`, title, title]);
});

function thinkingSince(at: number) {
  return (
    <AssistantMessage
      live={{
        clock: { at, linked: true, start: 100_000, waited: 0 },
        step: { kind: 'thinking' },
      }}
      progress={new Map()}
      results={new Map([['a', { output: '', status: 'done' }]])}
      row={savedReply(parts.slice(0, 1))}
    />
  );
}

test('a run’s line starts as the mark alone, then counts, sums up and stalls', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'clearTimeout', 'setTimeout'] });
  vi.setSystemTime(100_000);

  const { screen } = await renderWithQuery(thinkingSince(100_000));

  const shown = () => {
    const line = screen.container.querySelector('[data-slot=run-line]');

    return [
      line?.querySelector('[data-slot=live-mark]')?.getAttribute('data-state'),
      line?.getAttribute('data-stalled'),
      line?.querySelector('[data-slot=run-line-row]')?.textContent,
    ];
  };

  const seen = [shown()];

  for (const [wait, at] of [
    [2_000, 100_000],
    [8_000, 110_000],
    [20_000, 110_000],
    [30_000, 110_000],
    [0, 160_000],
  ] as const) {
    vi.advanceTimersByTime(wait);

    await screen.rerender(thinkingSince(at));

    seen.push(shown());
  }

  expect(seen).toEqual([
    ['pondering', null, 'Thinking'],
    ['pondering', null, 'ThinkingThinking'],
    ['pondering', null, 'Thinking·10sThinking'],
    [
      'pondering',
      'true',
      'Thinking·30s·still on it, the model is slow right nowThinking',
    ],
    [
      'pondering',
      'true',
      'Thinking·1m 0s·still on it, the model is slow right nowThinking',
    ],
    ['pondering', null, 'Thinking·1m 0sThinking'],
  ]);

  expect(
    screen
      .getByRole('button', { name: 'Steps' })
      .element()
      .getAttribute('aria-expanded')
  ).toBe('false');
});

test('a finished turn’s steps say how long they took and where the model thought or stalled', async () => {
  stubPreferences();

  const { screen } = await renderWithQuery(
    <AssistantMessage
      progress={new Map()}
      results={
        new Map<string, ToolResult>([
          [
            'a',
            {
              output: '',
              span: { end: 6_000, start: 4_000 },
              status: 'done',
            },
          ],
          ['b', { output: '', status: 'done' }],
        ])
      }
      row={savedReply([{ thinking: 'foo', type: 'thinking' }, ...parts], {
        rounds: [
          { at: 0, parts: 2, span: { end: 4_000, start: 0 } },
          { at: 2, parts: 3, span: { end: 16_000, start: 15_000 } },
        ],
        span: { end: 16_000, start: 0 },
      })}
    />
  );

  await screen.getByRole('button', { name: 'Worked for 16s' }).click();

  expect(
    [...screen.container.querySelectorAll('[data-slot=trace-line]')].map(
      (row) => row.textContent
    )
  ).toEqual([
    'Thought· 4s',
    'Searched the web for “foo”· 2s',
    'Waited on the model· 9s',
    'Read a page',
  ]);
});

test('a short one-step turn’s receipt is the step itself', async () => {
  const { screen } = await renderWithQuery(
    <AssistantMessage
      progress={new Map()}
      results={
        new Map([
          [
            'a',
            {
              details: { count: 3, results: [] },
              output: 'baz',
              status: 'done',
            },
          ],
        ])
      }
      row={savedReply(parts.slice(0, 2), { span: { end: 2_000, start: 0 } })}
    />
  );

  const line = screen.container.querySelector('[data-slot=run-line-row]');

  await screen
    .getByRole('button', { name: 'Searched the web for “foo”' })
    .click();

  await expect.element(screen.getByText('baz')).toBeVisible();

  expect(line?.textContent).toBe('Searched the web for “foo”·3 results');
});

test('a model backing off shows on the line with its countdown and reason', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'clearTimeout', 'setTimeout'] });
  vi.setSystemTime(100_000);

  const { screen } = await renderWithQuery(trying({ kind: 'thinking' }));

  await screen.rerender(
    trying({ backoff: { at: 104_000, error: 'foo' }, kind: 'retrying' })
  );

  expect(
    screen.container.querySelector('[data-slot=run-line-row]')?.textContent
  ).toBe('Retryingin 4s·fooRetrying');
});

function trying(step: LiveRun['step']) {
  return (
    <AssistantMessage
      live={{
        clock: { at: 100_000, linked: true, start: 100_000, waited: 0 },
        step,
      }}
      progress={new Map()}
      results={new Map()}
      row={streamingReply([])}
    />
  );
}

function writing(activity: string) {
  return (
    <AssistantMessage
      live={{
        clock: { at: Date.now(), linked: true, start: 0, waited: 0 },
        step: { activity, kind: 'thinking' },
      }}
      progress={new Map()}
      results={new Map()}
      row={streamingReply([])}
    />
  );
}

test('the seconds follow a new verb at once instead of waiting behind the old one', async () => {
  const { screen } = await renderWithQuery(writing('foo foo foo foo foo foo'));

  await screen.rerender(writing('bar'));

  const gap = () => {
    const shown = [
      ...screen.container.querySelectorAll('[data-slot=run-line-verb]'),
    ].find((line) => line.textContent === 'bar');

    const dot = shown?.parentElement?.nextElementSibling;

    return (
      shown &&
      dot &&
      Math.round(
        dot.getBoundingClientRect().left - shown.getBoundingClientRect().right
      )
    );
  };

  await expect.poll(gap).toBe(4);
});

test('a stopped reply says what it keeps', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const { screen } = await renderWithQuery(
    <AssistantMessage
      failure='aborted'
      latest
      progress={new Map()}
      results={results}
      row={savedReply(parts, { span: { end: 19_000, start: 0 } })}
    />
  );

  await expect
    .element(screen.getByRole('alert'))
    .toHaveTextContent(
      'Stopped · 1 finished step and the partial answer are kept'
    );
});
