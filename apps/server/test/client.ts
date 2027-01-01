import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import {
  type Conversation,
  type ConversationId,
  type EntryId,
  GenerationTask,
  ToolTask,
} from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import type { ToolName } from '@lab/protocol/details';
import { expect, onTestFinished, spyOn } from 'bun:test';
import { z } from 'zod';

import app from '../src/app';
import { db } from '../src/core/db';
import { harness } from '../src/core/harness';
import { toConversationId } from '../src/core/ids';
import { requireChat } from '../src/core/records';
import { extensions } from '../src/extensions';
import { COMMAND_HEADER } from '../src/http/command';
import { flushAll, startPipelines } from '../src/pipelines';
import { openLabHarness } from '../src/runtime';
import { script, toolCall } from './models';

const PATIENCE_MS = 4_500;

type Found<T> = T | false | null | undefined;

// The SDK's types are made from what routes declare.
function checkDeclared(method: string, path: string, body: unknown) {
  const { pathname } = new URL(`/api${path}`, 'http://localhost');

  const [matched] = app.router.match(method, pathname);

  for (const [[handler]] of matched) {
    if ('output' in handler && handler.output instanceof z.ZodType) {
      expect(handler.output.parse(body)).toEqual(body);
    }
  }
}

export async function call(
  headers: Headers,
  method: string,
  path: string,
  body?: unknown
) {
  const response = await raw(headers, path, method, body);

  const text = await response.text();

  const json = text ? JSON.parse(text) : null;

  if (response.ok && json !== null) {
    checkDeclared(method, path, json);
  }

  return { body: json, status: response.status };
}

export async function idle(id: ConversationId) {
  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  await conversation?.waitForIdle(BACKGROUND_CONTEXT);

  const { tasks } = await harness().inspect(BACKGROUND_CONTEXT);

  await Promise.all(
    tasks
      .filter(
        ({ record }) =>
          record.conversationId === id && record.kind === 'lab.title.generate'
      )
      .map(({ record }) => harness().waitForTask(record.id, BACKGROUND_CONTEXT))
  );
}

export async function create(headers: Headers) {
  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  await idle(body.id);

  return toConversationId(body.id);
}

export async function until<T>(
  what: string,
  look: () => Found<T> | Promise<Found<T>>
): Promise<T> {
  const deadline = performance.now() + PATIENCE_MS;

  while (performance.now() < deadline) {
    const found = await look();

    if (found) {
      return found;
    }

    await Bun.sleep(5);
  }

  throw new Error(`Still waiting for ${what}`);
}

export async function untilAsked(headers: Headers, id: number, callId: string) {
  await until(`chat ${id} to ask ${callId}`, async () => {
    const { body } = await call(headers, 'GET', '/conversations/unread');

    return (
      body.waiting as { ask: { callId: string } | null; id: number }[]
    ).some((item) => item.id === id && item.ask?.callId === callId);
  });
}

export async function answer(
  headers: Headers,
  id: number,
  callId: string,
  value: string
) {
  await untilAsked(headers, id, callId);

  return call(headers, 'POST', `/conversations/${id}/answers`, {
    answer: value,
    callId,
  });
}

async function answering() {
  const { tasks } = await harness().inspect(BACKGROUND_CONTEXT);

  const chatsWith = (kind: string) =>
    new Set(
      tasks.flatMap(({ record }) =>
        record.kind === kind ? [record.conversationId] : []
      )
    );

  return (
    chatsWith(GenerationTask.definition.name).difference(
      chatsWith(ToolTask.definition.name)
    ).size > 0
  );
}

function allIdle() {
  return until('every chat to stop', async () => !(await answering()));
}

export async function settle(id?: ConversationId) {
  await (id === undefined ? allIdle() : idle(id));

  await flushAll();
}

export async function restart(meanwhile?: () => Promise<unknown>) {
  await flushAll();
  await harness().close(BACKGROUND_CONTEXT);

  await meanwhile?.();

  await openLabHarness();

  startPipelines();
  harness().resume();
}

export async function chat(headers: Headers, body: object) {
  const { body: created } = await call(headers, 'POST', '/conversations', body);

  await settle(created.id);

  return toConversationId(created.id);
}

export async function answered(
  headers: Headers,
  answers: [callId: string, value: string][]
) {
  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  for (const [callId, value] of answers) {
    await answer(headers, body.id, callId, value);
  }

  await settle(body.id);

  return toConversationId(body.id);
}

export type Item = {
  conversationId: ConversationId;
  data?: unknown;
  id: EntryId;
  kind: string;
  model?: {
    content: unknown;
    details?: unknown;
    isError?: boolean;
    model?: string;
    role: string;
  }[];
};

export async function entries(headers: Headers, id: number) {
  const { body } = await call(
    headers,
    'GET',
    `/conversations/${id}/entries?order=ascending`
  );

  return body.items as Item[];
}

export async function branch(headers: Headers, id: number, body: object) {
  const created = await call(
    headers,
    'POST',
    `/conversations/${id}/branches`,
    body
  );

  await settle(created.body.id);

  return toConversationId(created.body.id);
}

export function listed(id: number, overrides: object = {}) {
  return {
    activity: 'unread',
    id,
    owned: true,
    pinned: false,
    projectId: null,
    shared: false,
    title: 'foo',
    ...overrides,
  };
}

export async function upload(
  headers: Headers,
  document = new File(['foo'], 'foo.pdf', { type: 'application/pdf' }),
  thumbnail?: File
) {
  const form = new FormData();

  form.set('document', document);

  if (thumbnail) {
    form.set('thumbnail', thumbnail);
  }

  const response = await app.request('/api/uploads', {
    body: form,
    headers,
    method: 'POST',
  });

  return {
    body: JSON.parse(await response.text()),
    status: response.status,
  };
}

export async function spent(id: ConversationId, cost = 2) {
  const { ownerId } = await requireChat(id);

  await db.insert(schema.usageEvent).values({
    cacheRead: 0,
    cacheWrite: 0,
    conversationId: id,
    cost,
    createdAt: new Date(),
    input: 0,
    model: 'foo',
    output: 0,
    ownerId,
    provider: 'foo',
  });
}

export async function saveTask(
  ownerId: string,
  values: Partial<typeof schema.scheduledTask.$inferInsert> = {}
) {
  const [task] = await db
    .insert(schema.scheduledTask)
    .values({
      cron: '0 9 * * *',
      description: 'foo',
      ownerId,
      prompt: 'foo',
      timezone: 'UTC',
      title: 'foo',
      ...values,
    })
    .returning();

  return task!;
}

export async function resetWorkspace() {
  await db
    .update(schema.workspace)
    .set({ allowedModels: null, defaultModel: null, imageModel: null });
}

export async function dictate(headers: Headers, type: string) {
  const form = new FormData();

  form.set('audio', new File(['foo'], 'foo'));
  form.set('type', type);

  const response = await app.request('/api/dictation', {
    body: form,
    headers,
    method: 'POST',
  });

  return [response.status, await response.json()];
}

export async function connectProvider(headers: Headers, id: string) {
  await call(headers, 'PUT', `/providers/${id}`, {
    apiKey: 'qux',
    method: 'api_key',
  });

  onTestFinished(async () => {
    await call(headers, 'DELETE', `/providers/${id}`);
  });
}

export function failTitle(conversation: Conversation) {
  const submit = spyOn(conversation, 'submit');

  const commit = conversation.commit.bind(conversation);

  spyOn(conversation, 'commit').mockImplementation(async (...args) => {
    if (submit.mock.calls.length > 0) {
      throw new Error('foo');
    }

    return commit(...args);
  });

  return conversation;
}

export async function pretendRunning(id: ConversationId) {
  const inspection = await harness().inspect(BACKGROUND_CONTEXT);

  spyOn(harness(), 'inspect').mockResolvedValueOnce({
    ...inspection,
    tasks: [
      {
        record: { background: false, conversationId: id },
        state: { kind: 'running' },
      } as (typeof inspection.tasks)[number],
    ],
  });
}

function agentTool(name: ToolName) {
  const tool = extensions
    .flatMap(({ tools = [] }) => tools)
    .find((registered) => registered.name === name);

  if (!tool) {
    throw new Error(`No tool ${name}`);
  }

  return tool;
}

export function failTool(name: ToolName) {
  spyOn(agentTool(name), 'execute').mockRejectedValue(new Error('foo'));
}

export function holdTool(name: ToolName) {
  const released = Promise.withResolvers<void>();

  const tool = agentTool(name);

  const execute = tool.execute.bind(tool);

  spyOn(tool, 'execute').mockImplementation(async (...args) => {
    const result = await execute(...args);

    await released.promise;

    return result;
  });

  return released.resolve;
}

export function hangingFetch() {
  const started = Promise.withResolvers<AbortSignal | null | undefined>();

  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      (_input: string | Request | URL, init?: RequestInit) => {
        started.resolve(init?.signal);

        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(init.signal?.reason)
          );
        });
      },
      { preconnect: fetch.preconnect }
    )
  );

  return started.promise;
}

export async function stopsQuickly(headers: Headers, id: number) {
  const stopped = call(headers, 'POST', `/conversations/${id}/abort`);

  expect(
    await Promise.race([
      stopped.then(({ status }) => status),
      Bun.sleep(1_000).then(() => 'still running'),
    ])
  ).toBe(200);
}

export function artifactChat(headers: Headers) {
  script(
    toolCall('artifact_create', {
      content: '<p>foo</p>',
      id: 'bar',
      title: 'Baz',
    }),
    fauxAssistantMessage('qux')
  );

  return chat(headers, { content: 'foo' });
}

export function send(
  input: string | Request | URL,
  init?: RequestInit
): Promise<Response> {
  return Promise.resolve(
    app.request(input, init, { timeout: () => undefined })
  );
}

export function raw(
  headers: Headers,
  path: string,
  method = 'GET',
  body?: unknown
) {
  return app.request(
    `/api${path}`,
    {
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: {
        ...Object.fromEntries(headers),
        'content-type': 'application/json',
      },
      method,
    },
    { timeout: () => undefined }
  );
}

type ToolResultEntry = {
  model?: {
    content: { text?: string }[];
    details?: unknown;
    role: string;
  }[];
};

async function toolResults(headers: Headers, id: number) {
  const { body } = await call(
    headers,
    'GET',
    `/conversations/${id}/entries?order=ascending`
  );

  return (body.items as ToolResultEntry[]).flatMap(({ model }) =>
    model?.[0]?.role === 'toolResult' ? [model[0]] : []
  );
}

export async function toolOutputs(headers: Headers, id: number) {
  return (await toolResults(headers, id)).map(({ content }) =>
    content.map(({ text }) => text).join('')
  );
}

export async function toolDetails(headers: Headers, id: number) {
  return (await toolResults(headers, id)).map(({ details }) => details);
}

export async function ran(headers: Headers, code: string) {
  script(toolCall('codemode', { code }), fauxAssistantMessage('foo'));

  return toolOutputs(headers, await chat(headers, { content: 'foo' }));
}

type ToolCallEntry = {
  model?: { content: { id?: string; type: string }[]; role: string }[];
};

export function pendingToolCall(headers: Headers, id: number) {
  return until('a tool call', async () => {
    const { body } = await call(
      headers,
      'GET',
      `/conversations/${id}/entries?order=ascending`
    );

    return (body.items as ToolCallEntry[])
      .flatMap(({ model }) => model?.[0]?.content ?? [])
      .find(({ type }) => type === 'toolCall')?.id;
  });
}

export async function forks(headers: Headers, id: number) {
  return (await call(headers, 'GET', `/conversations/${id}`)).body.forks;
}

export function saying(headers: Headers) {
  return async (name: string, method: string, path: string, body?: object) => {
    const asking = new Headers(headers);

    asking.set(COMMAND_HEADER, name);

    const response = await raw(asking, path, method, body);

    return response.text();
  };
}
