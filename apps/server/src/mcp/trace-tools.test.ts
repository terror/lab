import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { expect, test } from 'bun:test';

import { agent } from '../../test/agent';
import { signIn } from '../../test/auth';
import { call, chat } from '../../test/client';
import { script, toolCall } from '../../test/models';
import type { TraceStep } from '../history/trace';

async function failingChat(headers: Headers) {
  script(
    toolCall('chat_read', { id: 1 }, 'bar'),
    fauxAssistantMessage('a'.repeat(50_000))
  );

  const id = await chat(headers, { content: 'foo' });

  const { body } = await call(headers, 'GET', `/conversations/${id}/trace`);

  const steps = body.steps as TraceStep[];

  const [failed] = steps.filter((step) => step.failed) as [TraceStep];

  return { failed, id, last: steps.at(-1) as TraceStep, steps };
}

function heading({ at, facts, id, title }: TraceStep) {
  return [`[${id}] ${title}`, at, ...facts].join(' · ');
}

test('chats are listed and searched with what they cost', async () => {
  const headers = await signIn();

  const id = await chat(headers, { content: 'foo' });

  await call(headers, 'PATCH', `/conversations/${id}`, { title: 'bar' });

  const use = await agent(headers);

  const today = new Date().toISOString().slice(0, 10);

  expect([
    await use('chat_list'),
    await use('chat_list', { query: 'foo' }),
    await use('chat_list', { before: '2000-01-01' }),
  ]).toEqual([
    { isError: false, text: `[${id}] bar (${today}) · $0.0000\nfoo` },
    { isError: false, text: `[${id}] bar (${today}) · $0.0000\n**foo**` },
    { isError: false, text: 'No matching chats.' },
  ]);
});

test('failed steps are found across chats', async () => {
  const headers = await signIn();

  await chat(headers, { content: 'foo' });

  const { failed, id, steps } = await failingChat(headers);

  await call(headers, 'PATCH', `/conversations/${id}`, { title: 'bar' });

  const use = await agent(headers);

  const today = new Date().toISOString().slice(0, 10);

  expect(await use('trace_failures')).toEqual({
    isError: false,
    text: [
      '1 of 2 chats had failed steps.',
      `# [${id}] bar (${today}) · 1 of ${steps.length} steps failed`,
      `${heading(failed)}\n${failed.text}`,
    ].join('\n\n'),
  });
});

test('a trace is skimmed, narrowed to failures, and read a step at a time', async () => {
  const headers = await signIn();

  const { failed, id, last, steps } = await failingChat(headers);

  const use = await agent(headers);

  const skimmed = await use('trace_read', { chat: id });

  const half = 'a'.repeat(200);

  expect({
    end: await use('trace_step', { chat: id, offset: 49_999, step: last.id }),
    failed: await use('trace_read', { chat: id, failed: true }),
    skimmed: [
      skimmed.text.startsWith(`Steps: ${steps.length}\n\n[`),
      skimmed.text.endsWith(
        `${heading(last)}\n${half}\n[… 49600 more characters …]\n${half}`
      ),
    ],
    start: await use('trace_step', { chat: id, step: last.id }),
    unknown: await use('trace_step', { chat: id, step: 1_000_000 }),
  }).toEqual({
    end: { isError: false, text: `${heading(last)}\n\na` },
    failed: {
      isError: false,
      text: `Failed steps: 1\n\n${heading(failed)}\n${failed.text}`,
    },
    skimmed: [true, true],
    start: {
      isError: false,
      text: `${heading(last)}\n\n${'a'.repeat(40_000)}\n\n[Showing characters 0–40000 of 50000. Call trace_step with offset 40000 to continue.]`,
    },
    unknown: { isError: true, text: 'Step not found' },
  });
});

test('an agent can’t read a shared chat', async () => {
  const headers = await signIn();

  const { body } = await call(await signIn(), 'GET', '/auth/get-session');

  const id = await chat(headers, { content: 'foo', people: [body.user.id] });

  const use = await agent(headers);

  expect([
    await use('trace_read', { chat: id }),
    await use('trace_step', { chat: id, step: 1 }),
  ]).toEqual([
    { isError: true, text: 'Chat not found' },
    { isError: true, text: 'Chat not found' },
  ]);
});

test('an agent reads only its owner’s chats', async () => {
  const id = await chat(await signIn(), { content: 'foo' });

  const use = await agent(await signIn());

  expect([
    await use('chat_list'),
    await use('trace_read', { chat: id }),
    await use('trace_step', { chat: id, step: 1 }),
  ]).toEqual([
    { isError: false, text: 'No matching chats.' },
    { isError: true, text: 'Chat not found' },
    { isError: true, text: 'Chat not found' },
  ]);
});
