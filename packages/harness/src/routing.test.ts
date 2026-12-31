import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  type FauxResponseFactory,
  contentText,
  createModels,
  fauxAssistantMessage,
  fauxProvider,
  fauxToolCall,
} from '@earendil-works/pi-ai';
import type {
  ConversationId,
  GenerationHooks,
  Harness,
  HookApi,
} from '@earendil-works/pi-durable';
import { expect, test } from 'bun:test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { compaction } from './extensions/compaction';
import { delegate } from './extensions/delegate';
import { title } from './extensions/title';
import { openHarness } from './index';
import { templates } from './prompts';
import { routing } from './routing';

const model = { modelId: 'baz', provider: 'stub' };

function workspace(key: string, respond: FauxResponseFactory) {
  const {
    models: listed,
    provider,
    setResponses,
  } = fauxProvider({
    models: [{ id: model.modelId }],
    provider: model.provider,
  });

  setResponses(Array.from({ length: 100 }, () => respond));

  const models = createModels({
    credentials: {
      delete: async () => undefined,
      list: async () => [],
      modify: async () => undefined,
      read: async () => ({ key, type: 'api_key' }),
    },
  });

  models.setProvider({
    ...provider,
    auth: {
      apiKey: {
        name: 'stub',
        resolve: async ({ credential }) => ({
          auth: { apiKey: credential?.key },
        }),
      },
    },
    getModels: () => listed.map((each) => ({ ...each, baseUrl: key })),
  });

  return models;
}

async function storage() {
  return join(await mkdtemp(join(tmpdir(), 'lab-')), 'lab.sqlite');
}

async function start(harness: Harness, content: string) {
  const conversation = await harness.createConversation(
    { agent: { model }, ownership: { kind: 'ownerless' } },
    BACKGROUND_CONTEXT
  );

  return {
    conversation,
    ask: () =>
      conversation.submit({ content, type: 'input' }, BACKGROUND_CONTEXT),
  };
}

type Messages = Parameters<FauxResponseFactory>[0]['messages'];

function textOf(messages: Messages) {
  return messages
    .filter(({ role }) => role === 'user')
    .map(({ content }) => contentText(content ?? '', ''))
    .join('\n');
}

function labelOf(messages: Messages) {
  return textOf(messages).includes('foo') ? 'foo' : 'bar';
}

function kindOf(prompt: string) {
  if (prompt === templates.title) {
    return 'title';
  }

  if (prompt === templates.compaction({ instructions: null })) {
    return 'compaction';
  }

  return prompt.includes('context summarization assistant')
    ? 'fallback'
    : undefined;
}

test('every request uses the key of its chat’s workspace', async () => {
  const requests: string[] = [];

  const seen = new Map<string, number>();

  const held = new Map(
    ['foo chat', 'bar chat', 'foo fallback', 'bar fallback'].map((name) => [
      name,
      Promise.withResolvers<void>(),
    ])
  );

  const arrived = (kind: string) =>
    Promise.all(
      ['foo', 'bar'].map((name) => held.get(`${name} ${kind}`)!.promise)
    );

  const cutOff =
    (kind: string): FauxResponseFactory =>
    async ({ messages }, options) => {
      held.get(`${labelOf(messages)} ${kind}`)?.resolve();

      await new Promise((resolve) => {
        options?.signal?.addEventListener('abort', resolve);
      });

      return fauxAssistantMessage('qux');
    };

  const failed = fauxAssistantMessage('', {
    errorMessage: 'qux',
    stopReason: 'error',
  });

  const answers: Record<string, FauxResponseFactory> = {
    'chat 1': () =>
      fauxAssistantMessage('', {
        errorMessage: 'overloaded',
        stopReason: 'error',
      }),
    'chat 2': ({ messages }) =>
      fauxAssistantMessage(
        fauxToolCall('delegate', {
          tasks: [{ prompt: `brief ${labelOf(messages)}`, title: 'baz' }],
        }),
        { stopReason: 'toolUse' }
      ),
    'chat 4': cutOff('chat'),
    'compaction 1': () => failed,
    'compaction 2': () => failed,
    'fallback 1': cutOff('fallback'),
  };

  const respond: FauxResponseFactory = (context, options, state, requested) => {
    const { messages } = context;

    const prompt = messages
      .filter(({ role }) => role === 'system')
      .map((message) => contentText(message.content ?? '', ''))
      .join('\n');

    const chat = textOf(messages).startsWith('brief') ? 'subagent' : 'chat';

    const kind = kindOf(prompt) ?? chat;

    const label = labelOf(messages);

    const count = (seen.get(`${label} ${kind}`) ?? 0) + 1;

    seen.set(`${label} ${kind}`, count);

    requests.push(
      `${label} ${kind} ${count}: ${options?.apiKey} ${requested.baseUrl}`
    );

    return (
      answers[`${kind} ${count}`]?.(context, options, state, requested) ??
      fauxAssistantMessage('qux')
    );
  };

  const workspaces = [workspace('foo', respond), workspace('bar', respond)];

  const chats = new Map<ConversationId, number>();

  const opened: { harness?: Harness } = {};

  const modelsFor = async (id: ConversationId) => {
    const record = await opened.harness?.commit(
      (tx) => tx.conversation(id),
      BACKGROUND_CONTEXT
    );

    return workspaces[
      chats.get(record?.owner?.conversationId ?? id) ?? Number.NaN
    ]!;
  };

  const path = await storage();

  const open = async () => {
    const harness = await openHarness({
      catalog: workspaces[0]!,
      extensions: [
        compaction(modelsFor, () => undefined),
        delegate(
          async () => undefined,
          async () => []
        ),
        title(modelsFor, () => undefined),
      ],
      hiddenTools: async () => new Set(),
      modelsFor,
      path,
    });

    opened.harness = harness;

    return harness;
  };

  const first = await open();

  const started = await Promise.all([start(first, 'foo'), start(first, 'bar')]);

  for (const [index, { conversation }] of started.entries()) {
    chats.set(conversation.id, index);
  }

  await Promise.all(
    started.map(async ({ ask, conversation }) => {
      await ask();
      await conversation.waitForIdle(BACKGROUND_CONTEXT);
      await ask();
    })
  );

  await arrived('chat');

  await first.close(BACKGROUND_CONTEXT);

  const second = await open();

  await Promise.all(
    started.map(async ({ conversation: { id } }) => {
      const conversation = (await second.conversation(id, BACKGROUND_CONTEXT))!;

      await conversation.waitForIdle(BACKGROUND_CONTEXT);

      await conversation.configure(
        { compaction: { keepRecentTokens: 1 } },
        BACKGROUND_CONTEXT
      );

      const { items } = await conversation.entries(
        { order: 'descending' },
        1,
        undefined,
        BACKGROUND_CONTEXT
      );

      const side = await conversation.commit(
        (tx) =>
          tx.forkConversation(id, items[0]!.id, {
            ownership: { kind: 'ownerless' },
          }),
        BACKGROUND_CONTEXT
      );

      chats.set(side.id, chats.get(id)!);

      const forked = (await second.conversation(side.id, BACKGROUND_CONTEXT))!;

      await conversation.compact(undefined, BACKGROUND_CONTEXT);

      await forked.submit(
        { content: 'quux', type: 'input' },
        BACKGROUND_CONTEXT
      );

      await forked.waitForIdle(BACKGROUND_CONTEXT);
    })
  );

  await arrived('fallback');

  await second.close(BACKGROUND_CONTEXT);

  const third = await open();

  const compacted = await Promise.all(
    started.map(async ({ conversation: { id } }) => {
      const conversation = (await third.conversation(id, BACKGROUND_CONTEXT))!;

      await conversation.waitForIdle(BACKGROUND_CONTEXT);

      const { items } = await conversation.entries(
        { order: 'descending' },
        1,
        undefined,
        BACKGROUND_CONTEXT
      );

      return items[0]?.kind;
    })
  );

  await third.close(BACKGROUND_CONTEXT);

  expect(compacted).toEqual(['pi.compaction', 'pi.compaction']);

  expect(requests.toSorted()).toEqual(
    ['bar', 'foo'].flatMap((name) =>
      [
        'chat 1',
        'chat 2',
        'chat 3',
        'chat 4',
        'chat 5',
        'chat 6',
        'compaction 1',
        'compaction 2',
        'fallback 1',
        'fallback 2',
        'subagent 1',
        'title 1',
      ].map((kind) => `${name} ${kind}: ${name} ${name}`)
    )
  );
}, 30_000);

test('requests that belong to no chat are refused', async () => {
  const requests: string[] = [];

  const own = workspace('foo', () => {
    requests.push('foo');

    return fauxAssistantMessage('foo');
  });

  const harness = await openHarness({
    catalog: own,
    extensions: [],
    hiddenTools: async () => new Set(),
    modelsFor: async () => own,
    path: await storage(),
  });

  await start(harness, 'foo');

  const { hooks, models } = routing(
    own,
    async () => own,
    async () => harness
  );

  const [listed] = models.getModels();

  const context = {
    messages: [{ content: 'foo', role: 'user' as const, timestamp: 0 }],
  };

  const blocked = [
    'cancelDeferred',
    'checkAuth',
    'classify',
    'complete',
    'fetchDeferred',
    'generateImages',
    'getAllAvailable',
    'getAuth',
    'getAvailable',
    'getAvailableOfType',
    'login',
    'logout',
    'refresh',
    'stream',
    'streamDeferred',
  ] as const;

  const message = 'Lab couldn’t tell which chat this request is for.';

  for (const name of blocked) {
    expect(models[name] as () => unknown).toThrow(message);
  }

  const generation = hooks[0]!.handlers as GenerationHooks;

  await generation.beforeRequest(
    context,
    { conversationId: 1 } as HookApi,
    BACKGROUND_CONTEXT
  );

  const streamed = await models.streamSimple(listed!, context).result();

  const completed = await models.completeSimple(listed!, context, {
    sessionId: 'foo',
  });

  await harness.close(BACKGROUND_CONTEXT);

  expect({
    errors: [streamed, completed].map(({ errorMessage }) => errorMessage),
    requests,
  }).toEqual({ errors: [message, message], requests: [] });
});

test('a chat can’t use a model its workspace doesn’t have', async () => {
  const requests: string[] = [];

  const other = workspace('foo', () => {
    requests.push('foo');

    return fauxAssistantMessage('foo');
  });

  const harness = await openHarness({
    catalog: other,
    extensions: [],
    hiddenTools: async () => new Set(),
    modelsFor: async () => createModels(),
    path: await storage(),
  });

  const { ask, conversation } = await start(harness, 'foo');

  const submission = await ask();

  const { reason } = await submission.wait(BACKGROUND_CONTEXT);

  const { items } = await conversation.entries(
    { order: 'descending' },
    1,
    undefined,
    BACKGROUND_CONTEXT
  );

  const [last] = items[0]?.model ?? [];

  await harness.close(BACKGROUND_CONTEXT);

  expect({
    error: last?.role === 'assistant' && last.errorMessage,
    reason,
    requests,
  }).toEqual({
    error: 'stub/baz isn’t available.',
    reason: 'model_error',
    requests: [],
  });
});
