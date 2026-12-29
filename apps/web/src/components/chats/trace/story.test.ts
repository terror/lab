import { type ModelStep, type ToolStep, traceTurns } from '@/lib/chat/trace';
import { agent, message, model, step, tool } from '@/test/trace';
import { expect, test } from 'vitest';

import {
  type Line,
  type Status,
  openingTurn,
  storyOf,
  verdictOf,
} from './story';

type Call = {
  args?: ModelStep['detail']['calls'][number]['args'];
  details?: ToolStep['detail']['details'];
  durationMs?: number;
  failed?: boolean;
  name: string;
  pending?: boolean;
  text?: string;
};

const idle: Status = { ending: null, running: false };

const reply = { text: 'foo' };

const denied = { approval: { action: 'foo', decision: 'denied', summary: [] } };

function run(command: string, rest: Partial<Call> = {}): Call {
  return { args: { command }, name: 'sandbox_exec', ...rest };
}

function broken(command: string, text = 'Exit code 1\n\nfoo'): Call {
  return run(command, { details: { exitCode: 1 }, failed: true, text });
}

function edit(path: string): Call {
  return { args: { path }, name: 'sandbox_edit' };
}

function search(query: string): Call {
  return { args: { query }, name: 'web_search' };
}

function stepsOf(calls: readonly Call[], end?: Partial<ModelStep['detail']>) {
  return [
    message(1),
    ...calls.flatMap(
      (
        {
          args = {},
          details = null,
          durationMs = 100,
          failed = false,
          name,
          pending = false,
          text = 'foo',
        },
        index
      ) => [
        model(index * 2 + 2, [], {
          calls: [{ args, id: String(index), name }],
          stopReason: 'toolUse',
        }),
        ...(pending
          ? []
          : [
              step(
                index * 2 + 3,
                { callId: String(index), details, durationMs, kind: 'tool' },
                { failed, text }
              ),
            ]),
      ]
    ),
    ...(end
      ? [
          model(calls.length * 2 + 2, [], end, {
            failed: end.stopReason === 'error',
          }),
        ]
      : []),
  ];
}

function outline(lines: readonly Line[], depth = 0): string[] {
  return lines.flatMap(({ lines: inside, note, title }) => [
    `${'  '.repeat(depth)}${title}`,
    ...(note
      ? [
          `${'  '.repeat(depth)}${note.red ? '!' : '-'} ${[note.name, note.text].filter(Boolean).join(': ')}`,
        ]
      : []),
    ...outline(inside, depth + 1),
  ]);
}

function told(steps: Parameters<typeof traceTurns>[0], status = idle) {
  return traceTurns(steps).map((turn) => [
    verdictOf(turn, status).text,
    ...outline(storyOf(turn, status).map((line) => ({ ...line, lines: [] }))),
  ]);
}

test('a run is told as a verdict and what Lab did', () => {
  expect({
    apart: told(
      stepsOf([broken('ls'), run('echo false'), run('ls || true')], reply)
    ),
    busy: told(
      stepsOf([search('foo')], { error: '529: foo', stopReason: 'error' })
    ),
    chained: told(
      stepsOf([broken('foo'), edit('bar'), run('foo && baz')], reply)
    ),
    declined: told(
      stepsOf([run('foo', { details: denied }), edit('foo/bar')], reply)
    ),
    empty: told([message(1)]),
    error: told(
      stepsOf([broken('foo', 'Exit code 1\n\nbar\nerror: baz\nqux')], reply)
    ),
    harness: told(
      stepsOf(
        [
          {
            failed: true,
            name: 'foo',
            text: '<harness>\n[error] bar\n</harness>',
          },
        ],
        reply
      )
    ),
    many: told(
      stepsOf([run('foo'), broken('bar'), broken('baz'), run('qux')], reply)
    ),
    quiet: told(
      stepsOf([{ name: 'plan_update' }, { name: 'schedule_unchanged' }])
    ),
    searches: told(stepsOf([search('foo'), search('bar')], reply)),
    slow: told(
      stepsOf(
        [
          run('foo', { durationMs: 90_000 }),
          { durationMs: 90_000, name: 'ask_user' },
        ],
        reply
      )
    ),
    stopped: told(stepsOf([run('foo', { pending: true })]), {
      ending: 'aborted',
      running: false,
    }),
    unknown: told(stepsOf([{ name: 'mcp__foo__bar' }], reply)),
    words: told(stepsOf([], reply)),
    working: told(stepsOf([run('foo', { pending: true })]), {
      ending: null,
      running: true,
    }),
  }).toEqual({
    apart: [['Replied in 8s', 'Ran echo false and 2 more', '- 1 failed']],
    busy: [
      [
        'Couldn’t answer because the provider is busy or limiting requests',
        'Searched the web for “foo”',
      ],
    ],
    chained: [
      ['Replied in 8s', 'Ran foo twice', '- Failed first, then worked'],
    ],
    declined: [['Replied in 6s', 'Didn’t run foo', 'Edited bar']],
    empty: [['Ended without a reply']],
    error: [['Replied in 4s', 'Ran foo', '- baz']],
    harness: [['Replied in 4s', 'Couldn’t run foo', '- bar']],
    many: [['Replied in 10s', 'Ran foo and 3 more', '- 2 failed']],
    quiet: [['Found nothing new']],
    searches: [['Replied in 6s', 'Searched the web for “foo” and 1 more']],
    slow: [
      ['Replied in 6s', 'Ran foo', '- Took 1m 30s', 'Asked you a question'],
    ],
    stopped: [['Stopped', 'Running foo', '- Stopped before it finished']],
    unknown: [['Replied in 4s', 'Used bar from foo']],
    words: [['Replied in 2s']],
    working: [['Still working', 'Running foo']],
  });
});

test('a subagent that stopped is named with its reason, and opens to its steps', () => {
  const steps = [
    message(1),
    model(2, [], {
      calls: [{ args: {}, id: 'bar', name: 'delegate' }],
      stopReason: 'toolUse',
    }),
    step(20, {
      callId: 'bar',
      details: {
        subagents: [
          { id: 9, status: 'failed', title: 'baz' },
          { id: 10, status: 'done', title: 'qux' },
          { status: 'failed', summary: 'foo\nbar', title: 'bob' },
        ],
      },
      durationMs: 100,
      kind: 'tool',
    }),
    message(4, agent),
    model(5, ['foo'], {}, { agent }),
    tool(6, 'foo', { agent, failed: true, text: 'broken' }),
    model(
      7,
      [],
      { error: '402: foo', stopReason: 'error' },
      { agent, failed: true }
    ),
    model(21, [], reply),
  ];

  const [turn] = traceTurns(steps);

  const alone = traceTurns(
    steps.map((each) => (each.id === 20 ? tool(20, 'bar') : each))
  )[0];

  expect({
    alone: alone && [
      verdictOf(alone, idle).text,
      ...storyOf(alone, idle).map(({ note }) => note),
    ],
    lines: turn && outline(storyOf(turn, idle)),
    verdict: turn && verdictOf(turn, idle).text,
  }).toEqual({
    alone: [
      'Replied, but the subagent stopped early',
      { name: 'baz', red: true, step: '7', text: 'not enough credits' },
    ],
    lines: [
      '3 subagents',
      '! 2 stopped early',
      '  baz',
      '  ! Not enough credits',
      '    Couldn’t run foo',
      '    - broken',
      '    No reply',
      '    ! Not enough credits',
      '  qux',
      '  bob',
      '  ! Foo',
    ],
    verdict: 'Replied, but 2 of 3 subagents stopped early',
  });
});

test('a long run is told in seven lines that keep every step', () => {
  const calls = Array.from({ length: 60 }, (_, index) =>
    index % 2 === 0
      ? edit(`foo-${index}`)
      : run(`bar-${index}`, index === 31 ? broken('baz') : {})
  );

  const [turn] = traceTurns(stepsOf(calls, reply));

  const lines = turn ? storyOf(turn, idle) : [];

  const stepsIn = ({ lines: inside, step: own }: Line): string[] =>
    own === undefined ? inside.flatMap(stepsIn) : [own];

  expect({
    failed: lines.flatMap(({ note }) => note?.text ?? []),
    lines: lines.length,
    steps: lines.flatMap(stepsIn).length,
  }).toEqual({ failed: ['Exit code 1'], lines: 7, steps: 60 });
});

test('a trace opens on the last run that had a problem', () => {
  const failed = { error: 'foo', stopReason: 'error' } as const;

  const good = [message(1), model(2, [], reply)];

  const bad = [message(3), model(4, [], failed, { failed: true })];

  const last = [message(5), model(6, [], reply)];

  expect([
    openingTurn(traceTurns([...good, ...bad, ...last]), idle)?.key,
    openingTurn(traceTurns([...good, ...last]), idle)?.key,
  ]).toEqual(['turn:3', 'turn:5']);
});
