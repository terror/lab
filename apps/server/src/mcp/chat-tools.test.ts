import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { expect, setSystemTime, spyOn, test } from 'bun:test';

import { agent } from '../../test/agent';
import { signIn } from '../../test/auth';
import {
  call,
  chat,
  holdTool,
  settle,
  toolOutputs,
  until,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { person } from '../../test/people';
import { chatState } from '../chats/activity';
import { toConversationId } from '../core/ids';

type Run = Awaited<ReturnType<typeof agent>>;

async function start(run: Run, message = 'foo') {
  const { text } = await run('chat_start', { message });

  const id = Number(/^Started chat (\d+) /.exec(text)?.[1]);

  return { id: toConversationId(id), text };
}

const schedule = {
  cron: '0 9 * * *',
  description: 'Every day at 9am',
  prompt: 'bar',
  title: 'foo',
};

test('an agent talks to Lab in a chat of its own', async () => {
  const run = await agent(await signIn());

  script(fauxAssistantMessage('bar'), fauxAssistantMessage('baz'));

  const { id, text } = await start(run);

  expect([
    text,
    await run('chat_wait', { chat: id }),
    await run('chat_send', { chat: id, message: 'qux' }),
    await run('chat_wait', { chat: id }),
  ]).toEqual([
    `Started chat ${id} at http://localhost:3000/c/${id}\nCall chat_wait for the answer.`,
    { isError: false, text: 'bar' },
    { isError: false, text: 'Sent. Call chat_wait for the answer.' },
    { isError: false, text: 'baz' },
  ]);
});

test('an agent can’t use chats people started', async () => {
  const headers = await signIn();

  const run = await agent(headers);

  const own = await chat(headers, { content: 'foo' });

  const { id: other } = await start(await agent(await signIn()));

  await settle(other);

  const refused = {
    isError: true,
    text: 'Only chats started by a coding agent can be used from here. Start one with chat_start.',
  };

  expect([
    await run('chat_send', { chat: own, message: 'bar' }),
    await run('chat_wait', { chat: own }),
    await run('chat_stop', { chat: own }),
    await run('chat_retry', { chat: own }),
    await run('chat_answer', { answer: 'bar', call: 'baz', chat: own }),
    await run('chat_send', { chat: other, message: 'bar' }),
  ]).toEqual([
    refused,
    refused,
    refused,
    refused,
    refused,
    { isError: true, text: 'Chat not found' },
  ]);
});

test('an agent loses its chat once people share it', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const run = await agent(owner.headers);

  const { id } = await start(run);

  await settle(id);

  await call(owner.headers, 'PUT', `/conversations/${id}/people`, {
    people: [member.id],
  });

  expect(await run('chat_wait', { chat: id })).toEqual({
    isError: true,
    text: 'Chat not found',
  });
});

test('an agent’s chat can’t touch your memories or other chats, even from a script', async () => {
  const headers = await signIn();

  const run = await agent(headers);

  const own = await chat(headers, { content: 'foo' });

  script(
    toolCall('remember', { text: 'bar' }),
    toolCall('chat_delete', { id: own }),
    toolCall('codemode', {
      code: `return await tools.chat_delete({ id: ${own} })`,
    }),
    fauxAssistantMessage('bar')
  );

  const { id } = await start(run);

  await settle(id);

  expect({
    memories: (await call(headers, 'GET', '/memory')).body.memories,
    outputs: await toolOutputs(headers, id),
    status: (await call(headers, 'GET', `/conversations/${own}`)).status,
  }).toEqual({
    memories: [],
    outputs: [
      '<harness>\n[error] Tool remember is not available\n</harness>',
      '<harness>\n[error] Tool chat_delete is not available\n</harness>',
      expect.stringContaining('TypeError: tools.chat_delete does not exist.'),
    ],
    status: 200,
  });
});

function isTrash({ name }: { name: string }) {
  return name === 'trash_list';
}

test('waiting for a long answer says how far Lab is', async () => {
  const run = await agent(await signIn());

  const release = holdTool('trash_list');

  const steps = [
    { status: 'done', text: 'bar' },
    { status: 'active', text: 'baz' },
    { status: 'pending', text: 'qux' },
  ];

  script(
    toolCall('plan_update', { steps }),
    toolCall('trash_list', {}),
    fauxAssistantMessage('quux')
  );

  const { id } = await start(run);

  await until('Lab to look in the trash', async () =>
    (await chatState(id)).calls.some(isTrash)
  );

  const now = Date.now();

  const sleep = spyOn(Bun, 'sleep').mockImplementation(async () => {
    setSystemTime(new Date(now + 60_000));
  });

  const early = await run('chat_wait', { chat: id });

  setSystemTime();
  sleep.mockRestore();
  release();

  const late = await run('chat_wait', { chat: id });

  expect([early.text, late.text]).toEqual([
    expect.stringMatching(
      /^Lab is still working, 6\d seconds after the last message\.\nStep 2 of 3: baz\nRunning now: trash_list\nCall chat_wait again, or chat_stop to stop it\.$/
    ),
    'quux',
  ]);
});

test('an agent answers questions but not approvals', async () => {
  const headers = await signIn();

  const run = await agent(headers);

  const release = holdTool('ask_user');

  script(
    toolCall('ask_user', { options: ['bar', 'baz'], question: 'foo' }, 'one'),
    toolCall('schedule_create', schedule, 'two'),
    fauxAssistantMessage('qux')
  );

  const { id } = await start(run);

  const asked = async () => ({
    text: (await run('chat_wait', { chat: id })).text,
    waiting: (
      await call(headers, 'GET', '/conversations/unread')
    ).body.waiting.map((item: { id: number }) => item.id),
  });

  const reply = (callId: string, answer: string) =>
    run('chat_answer', { answer, call: callId, chat: id });

  const question = await asked();

  const early = await reply('two', 'approved');

  const answered = await reply('one', 'bar');

  const next = asked();

  await Promise.race([next, Bun.sleep(100)]);

  release();

  const approval = await next;

  const refused = await reply('two', 'approved');

  await call(headers, 'POST', `/conversations/${id}/answers`, {
    answer: 'denied',
    callId: 'two',
  });

  await settle(id);

  const address = `http://localhost:3000/c/${id}`;

  expect({
    answered,
    approval,
    early,
    outputs: (await toolOutputs(headers, id))[0],
    question,
    refused,
  }).toEqual({
    answered: {
      isError: false,
      text: 'Answered. Call chat_wait for what Lab does next.',
    },
    approval: {
      text: [
        'Lab needs the user’s approval: Schedule “foo”',
        'Every day at 9:00 AM, UTC',
        'bar',
        `Only the user can approve or decline this, at ${address}`,
      ].join('\n'),
      waiting: [id],
    },
    early: {
      isError: true,
      text: 'This is no longer waiting for an answer.',
    },
    outputs: 'The user answered: bar',
    question: {
      text: 'Lab asks: foo\n- bar\n- baz\nAnswer with chat_answer and call one',
      waiting: [],
    },
    refused: {
      isError: true,
      text: `Only the user can answer this, at ${address}`,
    },
  });
});

test('an agent tries again after an error', async () => {
  const run = await agent(await signIn());

  script(
    fauxAssistantMessage('', { errorMessage: 'foo', stopReason: 'error' }),
    fauxAssistantMessage('bar')
  );

  const { id } = await start(run);

  expect([
    await run('chat_wait', { chat: id }),
    await run('chat_retry', { chat: id }),
    await run('chat_wait', { chat: id }),
  ]).toEqual([
    {
      isError: false,
      text: 'Lab stopped before finishing (model_error). Call chat_retry to try again.',
    },
    { isError: false, text: 'Trying again. Call chat_wait for the answer.' },
    { isError: false, text: 'bar' },
  ]);
});

test('an agent can only start so many chats a minute', async () => {
  const run = await agent(await signIn());

  const started = [];

  for (let attempt = 0; attempt < 10; attempt += 1) {
    started.push((await start(run)).id);
  }

  const limited = await run('chat_start', { message: 'foo' });

  await Promise.all(started.map(settle));

  expect(limited).toEqual({
    isError: true,
    text: expect.stringMatching(
      /^You’re doing that too often\. Try again in \d+ seconds\.$/
    ),
  });
});

test('models are listed with what chat_start needs', async () => {
  const headers = await signIn();

  const run = await agent(headers);

  const { body } = await call(headers, 'GET', '/models');

  const { text } = await run('model_list');

  expect({
    count: text.split('\n').length,
    usual: text.split('\n').filter((line) => line.endsWith('used by default')),
  }).toEqual({
    count: body.models.length,
    usual: [
      expect.stringContaining(
        `provider ${body.default.provider} · id ${body.default.id} · `
      ),
    ],
  });
});

test('an agent’s chat stays limited when its app outlives it', async () => {
  const headers = await signIn();

  const run = await agent(headers);

  script(
    toolCall('artifact_create', { content: 'foo', id: 'bar', title: 'Baz' }),
    fauxAssistantMessage('qux')
  );

  const { id } = await start(run);

  await settle(id);

  await call(headers, 'DELETE', `/conversations/${id}`);
  await call(headers, 'DELETE', `/trash/conversation/${id}`);

  const { text } = await run('command_run', { command: 'app_list' });

  const moved = toConversationId(Number(/^(\d+) /m.exec(text)?.[1]));

  script(toolCall('remember', { text: 'foo' }), fauxAssistantMessage('qux'));

  await run('chat_send', { chat: moved, message: 'foo' });
  await settle(moved);

  expect({
    kept: moved === id,
    output: (await toolOutputs(headers, moved)).at(-1),
  }).toEqual({
    kept: false,
    output: '<harness>\n[error] Tool remember is not available\n</harness>',
  });
});
