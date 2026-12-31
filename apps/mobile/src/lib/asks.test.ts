import type { LiveState } from '@earendil-works/pi-durable';
import { ANSWER_LENGTH } from '@lab/protocol/details';
import { expect, test } from 'bun:test';

import { type Ask, answerHint, pendingAsk, typedAnswer } from './asks';

function call(callId: string, name: string, details?: unknown) {
  return { callId, details, name, status: 'sleeping' };
}

const typed = (content: string) => ({ answer: content, callId: 'foo' });

const approval = (action: string, decision?: string) => ({
  approval: { action, decision, summary: ['bar'] },
});

function check(tools: unknown[], expected: ReturnType<typeof pendingAsk>) {
  expect(pendingAsk({ tools } as LiveState)).toEqual(expected);
}

test('what Lab waits for', () => {
  check([call('foo', 'web_search')], undefined);

  check([call('foo', 'location_ask')], { callId: 'foo', kind: 'location' });

  check(
    [call('foo', 'ask_user', { options: ['bar', 'baz'], question: 'bob' })],
    {
      callId: 'foo',
      kind: 'question',
      options: ['bar', 'baz'],
      question: 'bob',
    }
  );

  check(
    [
      call('a', 'forget', approval('foo', 'approved')),
      call('b', 'forget', approval('foo')),
      call('c', 'forget', approval('baz')),
      call('d', 'forget', approval('foo')),
    ],
    {
      action: 'foo',
      callId: 'b',
      kind: 'approval',
      requests: [
        { callId: 'b', summary: ['bar'] },
        { callId: 'd', summary: ['bar'] },
      ],
      tool: undefined,
    }
  );
});

test('what you type answers a question or a request for your location', () => {
  const location: Ask = { callId: 'foo', kind: 'location' };

  const question = {
    callId: 'foo',
    kind: 'question' as const,
    question: 'baz',
  };

  const request: Ask = {
    action: 'bar',
    callId: 'foo',
    kind: 'approval',
    requests: [],
  };

  expect([
    typedAnswer(undefined, 'bob', false),
    typedAnswer(request, 'bob', false),
    typedAnswer(location, 'bob', false),
    typedAnswer(location, 'bob', true),
    typedAnswer(location, '@Lab bob', true),
    typedAnswer(location, 'b'.repeat(ANSWER_LENGTH + 1), false),
  ]).toEqual([
    undefined,
    undefined,
    typed('bob'),
    undefined,
    typed('@Lab bob'),
    undefined,
  ]);

  expect([
    answerHint(undefined),
    answerHint(request),
    answerHint(location),
    answerHint({ ...question, options: ['bar'] }),
    answerHint({ ...question, options: [] }),
  ]).toEqual([
    undefined,
    undefined,
    'Type an address…',
    'Something else…',
    'Answer Lab’s question…',
  ]);
});
