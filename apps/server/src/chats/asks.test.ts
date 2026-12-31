import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  type FauxResponseStep,
  fauxAssistantMessage,
  fauxToolCall,
} from '@earendil-works/pi-ai';
import {
  type Conversation,
  type Extension,
  defineExtension,
} from '@earendil-works/pi-durable';
import {
  type Connector,
  QuestionsDoc,
  connectorsExtension,
  createRegistry,
  obj,
  requestApproval,
  text,
  waitingTool,
} from '@lab/harness';
import { expect, mock, test } from 'bun:test';

import { signIn, signInAdmin } from '../../test/auth';
import {
  answer,
  answered,
  call,
  holdTool,
  listed,
  pendingToolCall,
  saying,
  settle,
  spent,
  toolOutputs,
  until,
} from '../../test/client';
import { newChat, openEngine, storePath, toolResults } from '../../test/engine';
import { script, toolCall } from '../../test/models';
import { person } from '../../test/people';
import { startServer } from '../../test/serve';
import { env } from '../env';
import { chatState } from './activity';
import { ask } from './asks';

function untilWaiting(headers: Headers) {
  return until('a titled chat to ask', async () => {
    const { body } = await call(headers, 'GET', '/conversations/unread');

    return body.waiting[0]?.ask && body.waiting[0].title;
  });
}

async function lists(headers: Headers) {
  const [active, list, unread] = await Promise.all([
    call(headers, 'GET', '/conversations/active'),
    call(headers, 'GET', '/conversations'),
    call(headers, 'GET', '/conversations/unread'),
  ]);

  return { active: active.body, list: list.body, unread: unread.body };
}

test('a chat is listed as waiting while its question is unanswered', async () => {
  const headers = await signIn();

  const release = holdTool('ask_user');

  script(
    toolCall('ask_user', { options: ['bar', 'baz'], question: 'foo' }),
    fauxAssistantMessage('qux')
  );

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  const callId = await pendingToolCall(headers, body.id);

  await untilWaiting(headers);

  const waiting = await lists(headers);

  await call(headers, 'POST', `/conversations/${body.id}/answers`, {
    answer: 'baz',
    callId,
  });

  const { active, list, unread } = await lists(headers);

  release();

  await settle(body.id);

  const settled = await call(headers, 'GET', '/conversations');

  expect({
    answered: {
      active: active.chats,
      list: list.conversations,
      waiting: unread.waiting,
    },
    settled: settled.body.conversations,
    waiting,
  }).toEqual({
    answered: {
      active: [{ id: body.id, title: 'foo', waiting: false }],
      list: [
        listed(body.id, { activity: 'running', running: true, unread: false }),
      ],
      waiting: [],
    },
    settled: [listed(body.id)],
    waiting: {
      active: { chats: [{ id: body.id, title: 'foo', waiting: true }] },
      list: {
        conversations: [
          listed(body.id, {
            activity: 'waiting',
            running: true,
            unread: false,
            waiting: true,
          }),
        ],
        next: null,
      },
      unread: {
        asides: [],
        chats: [],
        messages: [],
        runs: [],
        waiting: [
          {
            ask: {
              callId,
              kind: 'question',
              options: ['bar', 'baz'],
              question: 'foo',
            },
            id: body.id,
            projectId: null,
            title: 'foo',
          },
        ],
      },
    },
  });
});

test('a chat waiting on an approval lists what it asks to do', async () => {
  const headers = await signIn();

  script(
    toolCall(
      'schedule_create',
      {
        cron: '0 9 * * *',
        description: 'Every day at 9am',
        prompt: 'bar',
        title: 'foo',
      },
      'baz'
    ),
    fauxAssistantMessage('qux')
  );

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  await untilWaiting(headers);

  const { unread } = await lists(headers);

  await call(headers, 'POST', `/conversations/${body.id}/answers`, {
    answer: 'denied',
    callId: 'baz',
  });

  await settle(body.id);

  expect(unread.waiting).toEqual([
    {
      ask: {
        action: 'Schedule “foo”',
        callId: 'baz',
        kind: 'approval',
        summary: ['Every day at 9:00 AM, UTC', 'bar'],
      },
      id: body.id,
      projectId: null,
      title: 'foo',
    },
  ]);
});

test('an answer is refused for a call that is not waiting, and once another answer was taken', async () => {
  const headers = await signIn();

  script(
    toolCall('ask_user', { options: ['bar', 'baz'], question: 'foo' }, 'qux'),
    fauxAssistantMessage('quux')
  );

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  await untilWaiting(headers);

  const path = `/conversations/${body.id}/answers`;

  const unknown = await call(headers, 'POST', path, {
    answer: 'bar',
    callId: 'corge',
  });

  const first = await call(headers, 'POST', path, {
    answer: 'bar',
    callId: 'qux',
  });

  const second = await call(headers, 'POST', path, {
    answer: 'baz',
    callId: 'qux',
  });

  await settle(body.id);

  const late = await call(headers, 'POST', path, {
    answer: 'bar',
    callId: 'qux',
  });

  const refused = {
    body: { error: 'This is no longer waiting for an answer.' },
    status: 409,
  };

  expect({
    first: first.status,
    late,
    outputs: await toolOutputs(headers, body.id),
    second,
    unknown,
  }).toEqual({
    first: 204,
    late: refused,
    outputs: ['The user answered: bar'],
    second: refused,
    unknown: refused,
  });
});

test('answers given together are all taken or all refused', async () => {
  const headers = await signIn();

  const task = {
    cron: '0 9 * * *',
    description: 'Every day at 9am',
    prompt: 'bar',
    title: 'foo',
  };

  script(
    fauxAssistantMessage(
      ['baz', 'qux'].map((id) => fauxToolCall('schedule_create', task, { id })),
      { stopReason: 'toolUse' }
    )
  );

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  await until(
    'both asks',
    async () => (await chatState(body.id)).calls.filter(ask).length === 2
  );

  const give = async (answers: [callId: string, answer: string][]) =>
    (
      await call(headers, 'POST', `/conversations/${body.id}/answers`, {
        answers: answers.map(([callId, value]) => ({ answer: value, callId })),
      })
    ).status;

  const refused = await give([
    ['baz', 'approved'],
    ['qux', 'approved'],
    ['qux', 'denied'],
  ]);

  const taken = await give([
    ['baz', 'denied'],
    ['qux', 'denied'],
  ]);

  await settle(body.id);

  expect({
    refused,
    taken,
    tasks: (await call(headers, 'GET', '/schedules')).body.tasks,
  }).toEqual({ refused: 409, taken: 204, tasks: [] });
});

test('an answer only settles the call it was given for', async () => {
  const headers = await signIn();

  const task = {
    cron: '0 9 * * *',
    description: 'Every day at 9am',
    prompt: 'bar',
    title: 'foo',
  };

  script(toolCall('schedule_create', task, 'baz'), fauxAssistantMessage('qux'));

  const id = await answered(headers, [['baz', 'approved']]);

  script(
    toolCall('schedule_create', { ...task, title: 'quux' }, 'baz'),
    fauxAssistantMessage('qux')
  );

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'foo',
  });

  await answer(headers, id, 'baz', 'denied');

  await settle(id);

  const { tasks } = (await call(headers, 'GET', '/schedules')).body;

  expect(tasks.map(({ title }: { title: string }) => title)).toEqual(['foo']);
});

test('a chat stops waiting once its approval is answered', async () => {
  const headers = await signInAdmin();

  const reached = Promise.withResolvers<void>();

  const released = Promise.withResolvers<void>();

  const server = startServer(async () => {
    reached.resolve();

    await released.promise;

    return new Response(null, { status: 500 });
  });

  script(
    toolCall(
      'connector_add',
      { name: 'Foo', url: `${server.url.href}mcp` },
      'foo'
    ),
    fauxAssistantMessage('bar')
  );

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  await untilWaiting(headers);

  await call(headers, 'POST', `/conversations/${body.id}/answers`, {
    answer: 'approved',
    callId: 'foo',
  });

  await reached.promise;

  const { list, unread } = await lists(headers);

  released.resolve();

  await settle(body.id);

  for (const { id } of (await call(headers, 'GET', '/connectors')).body
    .connectors) {
    await call(headers, 'DELETE', `/connectors/${id}`);
  }

  expect({
    listed: list.conversations.find(({ id }: { id: number }) => id === body.id)
      ?.waiting,
    waiting: unread.waiting,
  }).toEqual({ listed: false, waiting: [] });
});

test('an approval can be denied but not approved over the monthly limit', async () => {
  const headers = await signIn();

  script(
    toolCall(
      'schedule_create',
      {
        cron: '0 9 * * *',
        description: 'Every day at 9am',
        prompt: 'bar',
        title: 'foo',
      },
      'baz'
    )
  );

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  await untilWaiting(headers);

  await spent(body.id);

  env.LAB_MONTHLY_LIMIT = 1;

  const approved = await call(
    headers,
    'POST',
    `/conversations/${body.id}/answers`,
    { answer: 'approved', callId: 'baz' }
  );

  const denied = await call(
    headers,
    'POST',
    `/conversations/${body.id}/answers`,
    { answer: 'denied', callId: 'baz' }
  );

  await settle(body.id);

  expect({
    approved,
    denied: denied.status,
    tasks: (await call(headers, 'GET', '/schedules')).body.tasks,
  }).toEqual({
    approved: {
      body: {
        error:
          'You’ve used this month’s $1.00 limit. Ask the admin to raise it.',
      },
      status: 402,
    },
    denied: 204,
    tasks: [],
  });
});

async function store(chat: Conversation, value: string) {
  await chat.commit(async (tx) => {
    (await tx.doc(QuestionsDoc, chat.id)).answers.bar = value;
  }, BACKGROUND_CONTEXT);
}

async function afterRestart(
  extension: Extension,
  steps: readonly FauxResponseStep[],
  ready: Promise<void>,
  answers: { after?: string; before?: string }
) {
  const path = await storePath();

  const open = async () => {
    const registry = createRegistry();

    const opened = await openEngine(path, { registry });

    await Bun.sleep(10);

    registry.install(extension);
    opened.resume();

    return opened;
  };

  const first = await open();

  script(...steps, fauxAssistantMessage('baz'));

  const conversation = await newChat(first, [extension]);

  if (answers.before) {
    await store(conversation, answers.before);
  }

  await conversation.submit(
    { content: 'foo', type: 'input' },
    BACKGROUND_CONTEXT
  );

  await ready;
  await first.close(BACKGROUND_CONTEXT);

  const second = await open();

  const reopened = await second.conversation(
    conversation.id,
    BACKGROUND_CONTEXT
  );

  if (answers.after) {
    await store(reopened!, answers.after);
  }

  const results = await toolResults(reopened!);

  await second.close(BACKGROUND_CONTEXT);

  return results;
}

test('an approval can still be given after a restart', async () => {
  const asked = Promise.withResolvers<void>();

  const extension = defineExtension({
    name: 'foo',
    tools: [
      waitingTool({
        execute: async (_args, api, context) => {
          asked.resolve();

          const { decision } = await requestApproval(api, context, {
            action: 'foo',
            summary: [],
          });

          return { output: text(String(decision)) };
        },
        name: 'skill_update',
        parameters: obj({}),
      }),
    ],
  });

  expect(
    await afterRestart(
      extension,
      [toolCall('skill_update', {}, 'bar')],
      asked.promise,
      { after: 'approved' }
    )
  ).toEqual([[{ text: 'approved', type: 'text' }]]);
});

async function cutOff({
  allowed,
  readOnly,
}: {
  allowed: boolean;
  readOnly: boolean;
}) {
  const started = Promise.withResolvers<void>();

  const run = mock<Connector['call']>(async (_tool, _args, _api, context) => {
    started.resolve();

    if (run.mock.calls.length === 1) {
      await new Promise((_resolve, reject) => {
        const signal = context.abortSignal;

        signal?.addEventListener('abort', () => reject(signal.reason));
      });
    }

    return { isError: false, text: 'qux' };
  });

  const connectors = connectorsExtension('foo', [
    {
      call: run,
      choices: allowed ? { foo: 'allow' } : {},
      id: 1,
      look: async () => [],
      name: 'Foo',
      slug: 'foo',
      tools: [
        {
          description: 'foo',
          name: 'foo',
          parameters: obj({}),
          readOnly,
          title: 'foo',
        },
      ],
      trustReadOnly: false,
    },
  ]);

  const outputs = await afterRestart(
    connectors,
    [
      toolCall('tool_search', { query: 'foo' }),
      toolCall('mcp__foo__foo', {}, 'bar'),
    ],
    started.promise,
    { before: 'approved' }
  );

  return { calls: run.mock.calls.length, output: outputs.at(-1) };
}

test('a connector call cut off by a restart runs again only when it just reads', async () => {
  const unsure = {
    calls: 1,
    output: [
      {
        text: 'Lab restarted while this was running, so it may or may not have finished. Check before running it again.',
        type: 'text' as const,
      },
    ],
  };

  expect([
    await cutOff({ allowed: true, readOnly: true }),
    await cutOff({ allowed: true, readOnly: false }),
    await cutOff({ allowed: false, readOnly: false }),
  ]).toEqual([
    { calls: 2, output: [{ text: 'qux', type: 'text' }] },
    unsure,
    unsure,
  ]);
});

test('commands show what Lab asks and answer it', async () => {
  const headers = await signIn();

  script(
    toolCall('ask_user', { options: ['bar', 'baz'], question: 'foo' }),
    fauxAssistantMessage('qux')
  );

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  await pendingToolCall(headers, body.id);

  const path = `/conversations/${body.id}/answers`;

  const say = saying(headers);

  const asked = await say('chat_question', 'GET', path);

  const stranger = await saying(await signIn())('chat_answer', 'PATCH', path, {
    answer: 'bar',
  });

  const sent = await say('chat_answer', 'PATCH', path, { answer: 'baz' });

  await settle(body.id);

  expect({
    after: await say('chat_question', 'GET', path),
    asked,
    late: await say('chat_answer', 'PATCH', path, { answer: 'bar' }),
    outputs: await toolOutputs(headers, body.id),
    sent,
    stranger,
  }).toEqual({
    after: `Lab isn’t asking anything in chat ${body.id}`,
    asked: 'foo\n- bar\n- baz',
    late: '{"error":"Lab isn’t asking anything in this chat"}',
    outputs: [expect.stringContaining('baz')],
    sent: `Answered in chat ${body.id}`,
    stranger: '{"error":"Conversation not found"}',
  });
});

test('commands leave questions in shared chats to the app', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  script(
    toolCall('ask_user', { options: ['bar', 'baz'], question: 'foo' }),
    fauxAssistantMessage('qux')
  );

  const { body } = await call(owner.headers, 'POST', '/conversations', {
    content: '@Lab foo',
    people: [member.id],
  });

  const callId = await pendingToolCall(owner.headers, body.id);

  const refused = await saying(owner.headers)(
    'chat_answer',
    'PATCH',
    `/conversations/${body.id}/answers`,
    { answer: 'bar' }
  );

  await answer(owner.headers, body.id, callId, 'baz');

  await settle(body.id);

  expect(refused).toBe(
    '{"error":"Others can answer in this chat too, so open it in Lab"}'
  );
});
