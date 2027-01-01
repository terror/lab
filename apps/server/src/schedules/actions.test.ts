import { fauxAssistantMessage, fauxToolCall } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { expect, test } from 'bun:test';
import { asc, eq } from 'drizzle-orm';

import { agent } from '../../test/agent';
import { signIn } from '../../test/auth';
import {
  answer,
  branch,
  call,
  settle,
  toolOutputs,
  untilAsked,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { db } from '../core/db';
import { toConversationId } from '../core/ids';
import { runDueTasks } from './scheduler';

const task = {
  cron: '0 9 * * 1',
  prompt: 'bar',
  timezone: 'UTC',
  title: 'foo',
};

const unavailable =
  '<harness>\n[error] Tool remember is not available\n</harness>';

function remember() {
  script(toolCall('remember', { text: 'foo' }), fauxAssistantMessage('baz'));
}

async function onlyTask(headers: Headers) {
  return (await call(headers, 'GET', '/schedules')).body.tasks[0];
}

async function run(headers: Headers) {
  const { id } = await onlyTask(headers);

  const { body } = await call(headers, 'POST', `/schedules/${id}/run`);

  return toConversationId(body.task.conversationId);
}

async function news(headers: Headers) {
  const { body } = await call(headers, 'GET', '/conversations/unread');

  return {
    chats: body.chats.map((chat: { id: number }) => chat.id),
    waiting: body.waiting.map((chat: { id: number }) => chat.id),
  };
}

test('a task an agent makes says when it really runs and who made it', async () => {
  const headers = await signIn();

  const use = await agent(headers);

  const made = await use('schedule_create', task);

  const refused = await use('schedule_create', {
    ...task,
    computer: 'mac',
    description: 'Once a year',
  });

  const { agent: maker, description } = await onlyTask(headers);

  expect({ description, made, maker, refused: refused.text }).toEqual({
    description: 'Every Monday at 9:00 AM, UTC',
    made: {
      isError: false,
      text: expect.stringContaining('made by a coding agent'),
    },
    maker: expect.any(String),
    refused: expect.stringContaining(
      'Unrecognized keys: "computer", "description"'
    ),
  });
});

test('a task an agent makes stays limited, whatever happens to it', async () => {
  const headers = await signIn();

  const use = await agent(headers);

  await use('schedule_create', task);

  remember();

  const first = await run(headers);

  await settle(first);

  await call(headers, 'PATCH', `/schedules/${(await onlyTask(headers)).id}`, {
    prompt: 'qux',
  });

  remember();

  const again = await run(headers);

  await settle(again);

  const outputs = await toolOutputs(headers, first);

  await call(headers, 'DELETE', `/conversations/${first}`);
  await call(headers, 'DELETE', `/trash/conversation/${first}`);

  remember();

  const fresh = await run(headers);

  await settle(fresh);

  expect({
    fresh: fresh !== first && (await toolOutputs(headers, fresh)),
    memories: (await call(headers, 'GET', '/memory')).body.memories,
    outputs,
    same: again === first,
  }).toEqual({
    fresh: [unavailable],
    memories: [],
    outputs: [unavailable, unavailable],
    same: true,
  });
});

test('what an agent has a task do is outside content', async () => {
  const headers = await signIn();

  const use = await agent(headers);

  await use('schedule_create', task);

  script(
    toolCall('project_create', { name: 'foo' }, 'one'),
    fauxAssistantMessage('baz')
  );

  const id = await run(headers);

  await untilAsked(headers, id, 'one');

  const { waiting } = await news(headers);

  await answer(headers, id, 'one', 'denied');
  await settle(id);

  expect({
    projects: (await call(headers, 'GET', '/projects')).body.projects,
    waiting,
  }).toEqual({ projects: [], waiting: [id] });
});

test('you hear what an agent’s task finds and asks, but not its other chats', async () => {
  const headers = await signIn();

  const use = await agent(headers);

  await use('schedule_create', task);

  script(
    toolCall('ask_user', { options: ['bar', 'baz'], question: 'foo' }, 'one'),
    fauxAssistantMessage('qux')
  );

  const id = await run(headers);

  await untilAsked(headers, id, 'one');

  const asked = await news(headers);

  await answer(headers, id, 'one', 'bar');
  await settle(id);

  const found = await news(headers);

  script(fauxAssistantMessage('quux'));
  await use('chat_send', { chat: id, message: 'foo' });
  await settle(id);

  expect({ asked, found, later: await news(headers) }).toEqual({
    asked: { chats: [], waiting: [id] },
    found: { chats: [id], waiting: [] },
    later: { chats: [], waiting: [] },
  });
});

test('a task Lab makes in an agent’s chat is limited too', async () => {
  const headers = await signIn();

  const use = await agent(headers);

  script(
    toolCall(
      'schedule_create',
      { ...task, description: 'Every Monday' },
      'one'
    ),
    fauxAssistantMessage('baz')
  );

  const { text } = await use('chat_start', { message: 'foo' });

  const id = toConversationId(Number(/chat (\d+)/.exec(text)?.[1]));

  await untilAsked(headers, id, 'one');
  await answer(headers, id, 'one', 'approved');
  await settle(id);

  const [chat] = await db
    .select({ agent: schema.conversation.agent })
    .from(schema.conversation)
    .where(eq(schema.conversation.id, id));

  const { agent: maker, conversationId } = await onlyTask(headers);

  expect({ conversationId, maker, quiet: await news(headers) }).toEqual({
    conversationId: id,
    maker: chat?.agent,
    quiet: { chats: [], waiting: [] },
  });
});

test('a task you make isn’t limited', async () => {
  const headers = await signIn();

  await call(headers, 'POST', '/schedules', task);

  remember();

  await settle(await run(headers));

  const { memories } = (await call(headers, 'GET', '/memory')).body;

  expect([memories.length, (await onlyTask(headers)).agent]).toEqual([1, null]);
});

test('a task Lab makes in a fork of an agent’s chat is limited too', async () => {
  const headers = await signIn();

  const use = await agent(headers);

  script(fauxAssistantMessage('bar'));

  const { text } = await use('chat_start', { message: 'foo' });

  const source = toConversationId(Number(/chat (\d+)/.exec(text)?.[1]));

  await settle(source);

  const fork = await branch(headers, source, { kind: 'fork' });

  script(
    toolCall('schedule_create', { ...task, description: 'foo' }, 'one'),
    fauxAssistantMessage('baz')
  );

  await call(headers, 'POST', `/conversations/${fork}/messages`, {
    content: 'foo',
  });

  await answer(headers, fork, 'one', 'approved');
  await settle(fork);

  await call(headers, 'DELETE', `/conversations/${fork}`);
  await call(headers, 'DELETE', `/trash/conversation/${fork}`);

  remember();

  const fresh = await run(headers);

  await settle(fresh);

  expect(await toolOutputs(headers, fresh)).toEqual([unavailable]);
});

test('a later quiet run doesn’t hide what an agent’s task found', async () => {
  const headers = await signIn();

  const use = await agent(headers);

  await use('schedule_create', { ...task, quiet: true });

  script(fauxAssistantMessage('foo'));

  const id = await run(headers);

  await settle(id);

  const { id: taskId } = await onlyTask(headers);

  const due = new Date(0);

  await db
    .update(schema.scheduledTask)
    .set({ nextRunAt: due })
    .where(eq(schema.scheduledTask.id, taskId));

  script(
    fauxAssistantMessage(fauxToolCall('schedule_unchanged', { note: 'bar' }), {
      stopReason: 'toolUse',
    })
  );

  await runDueTasks(due);
  await settle(id);

  const runs = await db
    .select({ status: schema.scheduledRun.status })
    .from(schema.scheduledRun)
    .where(eq(schema.scheduledRun.taskId, taskId))
    .orderBy(asc(schema.scheduledRun.id));

  expect([runs.map(({ status }) => status), await news(headers)]).toEqual([
    ['done', 'quiet'],
    { chats: [id], waiting: [] },
  ]);
});

test('an agent’s task still asks you after you try a failed run again', async () => {
  const headers = await signIn();

  const use = await agent(headers);

  await use('schedule_create', task);

  script(
    fauxAssistantMessage('', { errorMessage: 'foo', stopReason: 'error' })
  );

  const id = await run(headers);

  await settle(id);

  script(
    toolCall('ask_user', { options: ['bar', 'baz'], question: 'foo' }, 'one'),
    fauxAssistantMessage('qux')
  );

  await use('command_run', { command: 'chat_retry', values: { chat: id } });

  await answer(headers, id, 'one', 'bar');
  await settle(id);

  expect(await news(headers)).toEqual({ chats: [id], waiting: [] });
});
