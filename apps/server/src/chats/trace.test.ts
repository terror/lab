import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import type { EntryRecord } from '@earendil-works/pi-durable';
import { expect, test } from 'bun:test';

import { signIn } from '../../test/auth';
import { call, chat } from '../../test/client';
import { script, toolCall } from '../../test/models';
import { toConversationId, toEntryId } from '../core/ids';
import { traceStep } from './trace';

function check(
  entry: Partial<EntryRecord>,
  expected: Partial<ReturnType<typeof traceStep>>
) {
  expect(
    traceStep(
      {
        conversationId: toConversationId(1),
        id: toEntryId(2),
        kind: 'foo',
        ...entry,
      },
      null
    )
  ).toEqual({
    agent: null,
    at: '1970-01-01T00:00:00.000Z',
    detail: { kind: 'marker' },
    facts: [],
    failed: false,
    head: null,
    id: toEntryId(2),
    omits: [],
    text: '',
    title: 'foo',
    ...expected,
  });
}

test('each kind of entry is described with what the model saw', () => {
  check({}, { at: null });

  check(
    {
      data: { bar: 1 },
      edits: [{ action: 'omit', target: toEntryId(1) }],
    },
    {
      at: null,
      facts: ['omit entry 1'],
      omits: [toEntryId(1)],
      text: '{\n  "bar": 1\n}',
    }
  );

  check(
    {
      model: [
        {
          content: 'foo',
          role: 'system',
          sections: { bar: 'baz', qux: null },
          timestamp: 0,
          toolsAdded: [
            { description: '', name: 'foo', parameters: {} },
            { description: '', name: 'bar', parameters: {} },
          ],
          toolsRemoved: [{ name: 'baz' }],
        },
      ],
    },
    {
      detail: { kind: 'system' },
      text: 'foo\n\n<section name="bar">\nbaz\n</section>\n\n<section name="qux">\n[removed]\n</section>\n\nTools added: foo, bar\n\nTools removed: baz',
      title: 'System prompt',
    }
  );

  check(
    {
      data: {
        asked: false,
        author: { id: 'foo', name: 'bar' },
      },
      kind: 'lab.message',
      model: [
        {
          content: [
            { text: 'foo', type: 'text' },
            { data: 'bar', mimeType: 'image/png', type: 'image' },
          ],
          role: 'user',
          timestamp: 0,
        },
      ],
    },
    {
      detail: { kind: 'message' },
      facts: ['bar', 'not asking Lab'],
      text: 'foo\n\n[image/png]',
      title: 'User',
    }
  );

  check(
    {
      data: { scheduled: { run: 1, task: 2 } },
      kind: 'lab.message',
      model: [{ content: 'foo', role: 'user', timestamp: 0 }],
    },
    {
      detail: { kind: 'message' },
      facts: ['scheduled task 2'],
      text: 'foo',
      title: 'User',
    }
  );

  check(
    {
      head: toEntryId(1),
      kind: 'pi.compaction',
      model: [{ content: 'foo', role: 'user', timestamp: 0 }],
    },
    { head: toEntryId(1), text: 'foo', title: 'Compaction' }
  );

  check(
    {
      model: [
        {
          api: 'foo',
          content: [
            { thinking: 'foo', type: 'thinking' },
            { redacted: true, thinking: '', type: 'thinking' },
            {
              arguments: { bar: 1 },
              argumentsError: 'baz',
              id: 'foo',
              name: 'qux',
              type: 'toolCall',
            },
          ],
          durationMs: 1.4,
          errorMessage: 'bar',
          model: 'bar',
          provider: 'foo',
          role: 'assistant',
          stopReason: 'error',
          thinkingLevel: 'high',
          timestamp: 0,
          usage: {
            cacheRead: 3,
            cacheWrite: 4,
            cost: {
              cacheRead: 0,
              cacheWrite: 0,
              input: 0,
              output: 0,
              total: 0.5,
            },
            input: 1,
            output: 2,
            totalTokens: 10,
          },
        },
      ],
    },
    {
      detail: {
        cacheRead: 3,
        cacheWrite: 4,
        calls: [{ args: { bar: 1 }, id: 'foo', name: 'qux' }],
        cost: 0.5,
        durationMs: 1.4,
        error: 'bar',
        input: 1,
        kind: 'model',
        model: 'foo/bar',
        output: 2,
        stopReason: 'error',
        text: '',
        thinking: 'foo',
        thinkingLevel: 'high',
      },
      facts: [
        'foo/bar',
        'thinking high',
        '1 in',
        '3 cache read',
        '4 cache write',
        '2 out',
        '$0.5000',
        '1 ms',
        'error',
      ],
      failed: true,
      text: '<thinking>\nfoo\n</thinking>\n\n<thinking>\n[redacted]\n</thinking>\n\n<call tool="qux" id="foo">\n{\n  "bar": 1\n}\n</call>\n\nbaz\n\nbar',
      title: 'Assistant',
    }
  );

  check(
    {
      model: [
        {
          content: [{ text: 'foo', type: 'text' }],
          isError: true,
          nestedCalls: {
            calls: [{ id: 'baz', name: 'qux', status: 'ok' }],
            complete: true,
          },
          role: 'toolResult',
          timestamp: 0,
          toolCallId: 'foo',
          toolName: 'bar',
        },
      ],
    },
    {
      detail: {
        callId: 'foo',
        details: undefined,
        durationMs: null,
        kind: 'tool',
      },
      facts: ['foo', 'error'],
      failed: true,
      text: 'foo\n\n<nested-calls>\n{\n  "calls": [\n    {\n      "id": "baz",\n      "name": "qux",\n      "status": "ok"\n    }\n  ],\n  "complete": true\n}\n</nested-calls>',
      title: 'bar result',
    }
  );
});

test('a trace includes subagents and opens only for the owner', async () => {
  const headers = await signIn();

  script(
    toolCall('delegate', { tasks: [{ prompt: 'foo', title: 'bar' }] }),
    fauxAssistantMessage('baz'),
    fauxAssistantMessage('qux')
  );

  const id = await chat(headers, { content: 'foo' });

  const { body } = await call(headers, 'GET', `/conversations/${id}/trace`);

  const refused = await call(
    await signIn(),
    'GET',
    `/conversations/${id}/trace`
  );

  expect({
    ending: body.ending as unknown,
    refused: refused.status,
    running: body.running as unknown,
    steps: (body.steps as ReturnType<typeof traceStep>[]).map(
      ({ agent, title }) => [agent && agent.title, title]
    ),
  }).toEqual({
    ending: null,
    refused: 404,
    running: false,
    steps: [
      [null, 'User'],
      [null, 'System prompt'],
      [null, 'Assistant'],
      [null, 'delegate result'],
      ['bar', 'User'],
      ['bar', 'System prompt'],
      ['bar', 'Assistant'],
      [null, 'Assistant'],
    ],
  });
});
