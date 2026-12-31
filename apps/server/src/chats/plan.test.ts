import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { WatchHandle } from '@earendil-works/chord/watch';
import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import type { Conversation } from '@earendil-works/pi-durable';
import { PlanDoc } from '@lab/harness';
import { expect, spyOn, test } from 'bun:test';

import { signIn } from '../../test/auth';
import {
  branch,
  call,
  chat,
  create,
  entries,
  raw,
  settle,
  toolOutputs,
} from '../../test/client';
import { prompts, script, toolCall } from '../../test/models';
import { harness } from '../core/harness';

const guidance =
  'When a task takes several steps, call plan_update with a short checklist before you start, then update it as you go: mark a step active when you start it and done as soon as it is finished. The user sees the checklist live and can edit it while you work.';

test('the agent follows the plan the user edits while it works', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const edits: Awaited<ReturnType<typeof call>>[] = [];

  script(
    toolCall('plan_update', {
      steps: [
        { status: 'pending', text: 'foo' },
        { status: 'pending', text: 'bar' },
      ],
    }),
    async () => {
      edits.push(
        await call(headers, 'PUT', `/conversations/${id}/plan`, {
          base: [
            { status: 'pending', text: 'foo' },
            { status: 'pending', text: 'bar' },
          ],
          steps: [
            { status: 'done', text: 'foo' },
            { status: 'pending', text: 'baz' },
          ],
        })
      );

      return toolCall('plan_update', {
        steps: [
          { status: 'active', text: 'foo' },
          { status: 'pending', text: 'bar' },
        ],
      });
    },
    toolCall(
      'plan_update',
      {
        steps: [
          { status: 'done', text: 'foo' },
          { status: 'active', text: 'baz' },
        ],
      },
      'qux'
    ),
    fauxAssistantMessage('quux')
  );

  prompts.length = 0;

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'bar',
  });

  await settle(id);

  expect({
    edits,
    outputs: await toolOutputs(headers, id),
    plan: await harness().snapshot(PlanDoc, id, BACKGROUND_CONTEXT),
    prompts: prompts.map(({ plan }) => plan),
  }).toEqual({
    edits: [{ body: null, status: 204 }],
    outputs: [
      'Updated the plan.',
      'The user edited the plan since you last saw it, so your update was not saved. The plan:\n1. [done] foo\n2. [pending] baz\n\nFollow their plan, and keep their changes if you update it again.',
      'Updated the plan.',
    ],
    plan: {
      author: 'agent',
      callId: 'qux',
      steps: [
        { status: 'done', text: 'foo' },
        { status: 'active', text: 'baz' },
      ],
    },
    prompts: [
      `<plan>\n${guidance}\n</plan>`,
      `<plan>\n${guidance}\n\nThe plan:\n1. [pending] foo\n2. [pending] bar\n</plan>`,
      `<plan>\n${guidance}\n\nThe plan:\n1. [done] foo\n2. [pending] baz\n\nThe user edited the plan. Follow their version, and keep their changes when you update it.\n</plan>`,
      `<plan>\n${guidance}\n\nThe plan:\n1. [done] foo\n2. [active] baz\n</plan>`,
    ],
  });
});

test('an edit the user undoes is not an edit', async () => {
  const headers = await signIn();

  script(
    toolCall(
      'plan_update',
      { steps: [{ status: 'pending', text: 'foo' }] },
      'bar'
    ),
    fauxAssistantMessage('baz')
  );

  const id = await chat(headers, { content: 'foo' });

  for (const [before, status] of [
    ['pending', 'done'],
    ['done', 'pending'],
  ]) {
    await call(headers, 'PUT', `/conversations/${id}/plan`, {
      base: [{ status: before, text: 'foo' }],
      steps: [{ status, text: 'foo' }],
    });
  }

  expect(await harness().snapshot(PlanDoc, id, BACKGROUND_CONTEXT)).toEqual({
    author: 'agent',
    callId: 'bar',
    steps: [{ status: 'pending', text: 'foo' }],
  });
});

test('an edit to an older plan leaves the agent’s progress alone', async () => {
  const headers = await signIn();

  script(
    toolCall(
      'plan_update',
      { steps: [{ status: 'done', text: 'foo' }] },
      'bar'
    ),
    fauxAssistantMessage('baz')
  );

  const id = await chat(headers, { content: 'foo' });

  const edited = await call(headers, 'PUT', `/conversations/${id}/plan`, {
    base: [{ status: 'active', text: 'foo' }],
    steps: [
      { status: 'active', text: 'foo' },
      { status: 'pending', text: 'qux' },
    ],
  });

  expect({
    edited,
    plan: await harness().snapshot(PlanDoc, id, BACKGROUND_CONTEXT),
  }).toEqual({
    edited: {
      body: { error: 'The plan just changed. Try again.' },
      status: 409,
    },
    plan: {
      author: 'agent',
      callId: 'bar',
      steps: [{ status: 'done', text: 'foo' }],
    },
  });
});

test('only a plan the agent wrote can be edited', async () => {
  const headers = await signIn();

  const id = await create(headers);

  expect(
    await call(headers, 'PUT', `/conversations/${id}/plan`, {
      base: [],
      steps: [],
    })
  ).toEqual({ body: { error: 'Plan not found' }, status: 404 });
});

function readEvents(response: Response) {
  return response.body?.pipeThrough(new TextDecoderStream()).getReader();
}

async function nextPlan(
  reader: NonNullable<ReturnType<typeof readEvents>>
): Promise<unknown> {
  const { done, value } = await reader.read();

  if (done) {
    throw new Error('The event stream ended');
  }

  const data = /^event: plan\ndata: (.+)$/m.exec(value)?.[1];

  return data === undefined ? nextPlan(reader) : JSON.parse(data);
}

test('the event stream follows the plan', async () => {
  const headers = await signIn();

  script(
    toolCall(
      'plan_update',
      { steps: [{ status: 'pending', text: 'foo' }] },
      'bar'
    ),
    fauxAssistantMessage('baz')
  );

  const id = await chat(headers, { content: 'foo' });

  const response = await raw(headers, `/conversations/${id}/events`);

  const reader = readEvents(response);

  if (!reader) {
    throw new Error('missing event stream');
  }

  const written = await nextPlan(reader);

  await call(headers, 'PUT', `/conversations/${id}/plan`, {
    base: [{ status: 'pending', text: 'foo' }],
    steps: [{ status: 'done', text: 'foo' }],
  });

  const edited = await nextPlan(reader);

  await reader.cancel();

  expect([written, edited]).toEqual([
    {
      author: 'agent',
      callId: 'bar',
      steps: [{ status: 'pending', text: 'foo' }],
    },
    {
      author: 'user',
      callId: 'bar',
      steps: [{ status: 'done', text: 'foo' }],
    },
  ]);
});

test('a retried reply starts from the plan it had before it', async () => {
  const headers = await signIn();

  script(
    toolCall(
      'plan_update',
      { steps: [{ status: 'pending', text: 'foo' }] },
      'bar'
    ),
    fauxAssistantMessage('baz'),
    toolCall('plan_update', { steps: [{ status: 'done', text: 'foo' }] }),
    fauxAssistantMessage('qux')
  );

  const id = await chat(headers, { content: 'quux' });

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'corge',
  });

  await settle(id);

  const reply = (await entries(headers, id))
    .filter(({ model }) => model?.[0]?.role === 'assistant')
    .at(2);

  prompts.length = 0;

  const retried = await branch(headers, id, {
    entryId: reply?.id,
    kind: 'retry',
  });

  expect({
    plan: await harness().snapshot(PlanDoc, retried, BACKGROUND_CONTEXT),
    prompts: prompts.map(({ plan }) => plan),
  }).toEqual({
    plan: {
      author: 'agent',
      callId: 'bar',
      steps: [{ status: 'pending', text: 'foo' }],
    },
    prompts: [`<plan>\n${guidance}\n\nThe plan:\n1. [pending] foo\n</plan>`],
  });
});

test('a fork keeps the plan the user edited before it', async () => {
  const headers = await signIn();

  script(
    toolCall(
      'plan_update',
      { steps: [{ status: 'pending', text: 'foo' }] },
      'bar'
    ),
    fauxAssistantMessage('baz')
  );

  const id = await chat(headers, { content: 'foo' });

  await call(headers, 'PUT', `/conversations/${id}/plan`, {
    base: [{ status: 'pending', text: 'foo' }],
    steps: [{ status: 'done', text: 'qux' }],
  });

  const forked = await branch(headers, id, { kind: 'fork' });

  expect(await harness().snapshot(PlanDoc, forked, BACKGROUND_CONTEXT)).toEqual(
    {
      author: 'user',
      callId: 'bar',
      steps: [{ status: 'done', text: 'qux' }],
    }
  );
});

function watches(results: { value: unknown }[]) {
  return Promise.all(
    results.map(({ value }) => value as Promise<WatchHandle<unknown>>)
  );
}

test('the event stream stops following the plan when it stops following the chat', async () => {
  const headers = await signIn();

  script(
    toolCall(
      'plan_update',
      { steps: [{ status: 'pending', text: 'foo' }] },
      'bar'
    ),
    fauxAssistantMessage('baz')
  );

  const id = await chat(headers, { content: 'foo' });

  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  if (!conversation) {
    throw new Error('missing conversation');
  }

  const views = spyOn(
    Object.getPrototypeOf(conversation) as Conversation,
    'watch'
  );

  const plans = spyOn(harness(), 'watchDoc');

  const response = await raw(headers, `/conversations/${id}/events`);

  const reader = readEvents(response);

  if (!reader) {
    throw new Error('missing event stream');
  }

  await nextPlan(reader);

  for (const view of await watches(views.mock.results)) {
    await view.stop();
  }

  const ends = Promise.all(
    (await watches(plans.mock.results)).map(({ closed }) => closed)
  );

  expect(
    await Promise.race([ends, Bun.sleep(1_000).then(() => 'open')])
  ).toEqual([{ kind: 'stopped' }]);

  await reader.cancel();
});
