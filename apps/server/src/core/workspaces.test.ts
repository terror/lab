import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  type FauxResponseFactory,
  contentText,
  fauxAssistantMessage,
  fauxProvider,
} from '@earendil-works/pi-ai';
import {
  AgentDoc,
  type ConversationId,
  type ConversationView,
  LiveDoc,
} from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { templates } from '@lab/harness';
import { expect, onTestFinished, spyOn, test } from 'bun:test';
import { DrizzleQueryError, eq } from 'drizzle-orm';

import {
  anotherWorkspace,
  branch,
  call,
  chat,
  dictate,
  entries,
  idle,
  resetWorkspace,
  settle,
  toolOutputs,
} from '../../test/client';
import { memoryProvider } from '../../test/computer';
import { mac, share } from '../../test/mac';
import { prompts, script, toolCall } from '../../test/models';
import { withoutOldKeys } from '../../test/old-keys';
import {
  type Person,
  join,
  person,
  say,
  secondWorkspaceOf,
} from '../../test/people';
import { askModel } from '../artifacts/ask';
import { subscribeStatus } from '../chats/status';
import { dictationStatus, transcribe } from '../dictation/service';
import { env } from '../env';
import { generateImage } from '../images/service';
import {
  chosenChange,
  saveWorkspace,
  usableModel,
  workspaceModels,
} from '../models/models';
import { startPipelines } from '../pipelines';
import { searchPlaces } from '../places/service';
import { takeaway } from '../push/takeaway';
import { openLabHarness } from '../runtime';
import { useSandboxProvider } from '../sandbox/active-provider';
import { computerFor, computersOf } from '../sandbox/chat-computer';
import { chatPlace } from '../sandbox/place';
import { runTask } from '../schedules/scheduler';
import * as pages from '../web/page-reader';
import { fetchPage, searchWeb } from '../web/service';
import { credentials } from './credentials';
import { db } from './db';
import { harness } from './harness';
import { toConversationId } from './ids';
import * as reports from './report';

const GATEWAY = 'vercel-ai-gateway';

const model = { modelId: 'anthropic/claude-sonnet-5.5', provider: GATEWAY };

const earlierExtensions = [
  'codemode',
  'lab.answer',
  'lab.artifacts',
  'lab.artifact-apps',
  'lab.ask',
  'lab.assistant',
  'lab.cards',
  'lab.compaction',
  'lab.delegate',
  'lab.errors',
  'lab.images',
  'lab.output',
  'lab.plan',
  'lab.spend',
  'lab.title',
  'lab.web',
];

const helpers = Object.entries({
  app: templates.ask,
  compaction: templates.compaction({ instructions: null }),
  memory: templates.tidy,
  status: templates.status,
  takeaway: templates.takeaway,
  title: templates.title,
});

type Messages = Parameters<FauxResponseFactory>[0]['messages'];

function textOf(messages: Messages, role: Messages[number]['role']) {
  return messages
    .filter((message) => message.role === role)
    .map(({ content }) => contentText(content ?? '', ''))
    .join('\n');
}

function use(workspaceId: number, respond: FauxResponseFactory) {
  const { provider, setResponses } = fauxProvider({
    models: [
      { id: model.modelId },
      { id: 'anthropic/claude-haiku-5.5', input: ['text'] },
    ],
    provider: GATEWAY,
  });

  setResponses(Array.from({ length: 100 }, () => respond));

  const target = workspaceModels(workspaceId);

  const before = target.getProviders();

  target.clearProviders();

  target.setProvider({
    ...provider,
    auth: {
      apiKey: {
        name: 'foo',
        resolve: async ({ credential, ctx }) => {
          const key = credential?.key ?? (await ctx.env('AI_GATEWAY_API_KEY'));

          return key ? { auth: { apiKey: key } } : undefined;
        },
      },
    },
  });

  onTestFinished(() => {
    target.clearProviders();

    for (const each of before) {
      target.setProvider(each);
    }
  });
}

async function connect(workspaceId: number, key: string, search = 'exa') {
  const store = credentials(workspaceId);

  for (const id of [GATEWAY, 'geoapify', search]) {
    await store.modify(id, async () => ({ key, type: 'api_key' }));

    onTestFinished(() => store.delete(id));
  }
}

function offline() {
  return spyOn(globalThis, 'fetch').mockRejectedValue(new Error('foo'));
}

function thinking(text: string) {
  return {
    docs: {
      'pi.agent': { model },
      'pi.live': {
        generation: {
          attempt: 1,
          message: { content: [{ thinking: text, type: 'thinking' }] },
        },
      },
    },
  } as unknown as ConversationView;
}

function nameIn(text: string) {
  return text.includes('quux') ? 'quux' : 'qux';
}

function paid(key: string, imageModel: string) {
  return [
    `ai-gateway.vercel.sh ${imageModel}: Bearer ${key}`,
    `api.exa.ai: ${key}`,
    `api.geoapify.com: ${key}`,
    ...[
      'app',
      'brief',
      'chat',
      'compaction',
      'memory',
      'shared',
      'side',
      'status',
      'takeaway',
      'title',
    ].map((kind) => `${kind}: ${key}`),
  ];
}

async function lastMessage(id: ConversationId) {
  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  const page = await conversation?.entries(
    { order: 'descending' },
    1,
    undefined,
    BACKGROUND_CONTEXT
  );

  const last = page?.items[0]?.model?.[0];

  return last?.role === 'assistant'
    ? { error: last.errorMessage, text: contentText(last.content, '') }
    : undefined;
}

function refusal(work: Promise<unknown>) {
  return work.then(
    () => undefined,
    (error: unknown) => (error instanceof Error ? error.message : error)
  );
}

test('each workspace pays for its own chats with its own keys', async () => {
  await withoutOldKeys();

  const requests = { quux: new Set<string>(), qux: new Set<string>() };

  const respond: FauxResponseFactory = ({ messages }, options) => {
    const system = textOf(messages, 'system');

    const asked = textOf(messages, 'user');

    const name = nameIn(asked);

    const helper = helpers.find(([, prompt]) => prompt === system)?.[0];

    const kind = helper ?? asked.match(/chat|brief|side|shared/g)?.at(-1);

    requests[name].add(`${kind}: ${options?.apiKey}`);

    if (kind === 'chat' && messages.at(-1)?.role === 'user') {
      return toolCall('delegate', {
        tasks: [{ prompt: `${name} brief`, title: 'baz' }],
      });
    }

    return fauxAssistantMessage(`${name} `.repeat(50));
  };

  await anotherWorkspace();

  use(1, respond);
  use(2, respond);

  await Promise.all([connect(1, 'foo'), connect(2, 'bar')]);

  await saveWorkspace(1, { imageModel: 'corge' });

  onTestFinished(() => saveWorkspace(1, { imageModel: null }));

  const [first, second, member] = await Promise.all([
    person(),
    person(),
    person(),
  ]);

  const projectId = await secondWorkspaceOf(second);

  await join(member.id);

  spyOn(globalThis, 'fetch').mockImplementation((async (
    input: string | URL | Request,
    init?: RequestInit
  ) => {
    const url = new URL(input instanceof Request ? input.url : input);

    const headers = new Headers(init?.headers);

    const key =
      url.searchParams.get('apiKey') ??
      headers.get('x-api-key') ??
      headers.get('authorization');

    const body = typeof init?.body === 'string' ? init.body : '';

    const [, imageModel] = /"model":"([^"]+)"/.exec(body) ?? [];

    const paidTo = [url.hostname, imageModel].filter(Boolean).join(' ');

    if (key) {
      requests[nameIn(url.search + body)].add(`${paidTo}: ${key}`);
    }

    return Response.json(
      url.pathname.endsWith('/completions')
        ? { choices: [{ message: { content: 'baz' } }] }
        : { results: [] }
    );
  }) as typeof fetch);

  const signal = AbortSignal.timeout(10_000);

  const run = async (owner: Person, name: string, project?: number) => {
    const { headers } = owner;

    for (const index of Array.from({ length: 8 }).keys()) {
      await call(headers, 'POST', '/memory', { text: `${name} ${index}` });
    }

    const id = await chat(headers, {
      content: `${name} chat`,
      projectId: project,
    });

    const after = (await entries(headers, id)).at(-1)!.id;

    await branch(headers, id, {
      content: `${name} side`,
      entryId: after,
      kind: 'side',
    });

    const { body } = await call(headers, 'GET', '/conversations/unread');

    await takeaway({ finishedAt: body.chats.at(-1).finishedAt, id }, owner.id);

    await askModel(owner.id, id, name, signal);

    const status = subscribeStatus(id, async () => undefined);

    await status.report(thinking(`${name} `.repeat(100)));

    status.unsubscribe();

    await searchWeb(id, { query: name }, signal);
    await searchPlaces(id, { limit: 1, query: name }, undefined, signal);

    await generateImage(id, { images: [], name, prompt: name }, signal).catch(
      () => undefined
    );

    await call(headers, 'PUT', `/conversations/${id}/people`, {
      people: [member.id],
    });

    const conversation = (await harness().conversation(
      id,
      BACKGROUND_CONTEXT
    ))!;

    await conversation.configure(
      {
        compaction: { keepRecentTokens: 1 },
        extensions: earlierExtensions.map((extension) => ({ name: extension })),
      },
      BACKGROUND_CONTEXT
    );

    await say(member, id, `@Lab ${name} shared`);
    await settle(id);

    await call(headers, 'POST', `/conversations/${id}/compact`);
    await settle(id);
  };

  await Promise.all([run(first, 'qux'), run(second, 'quux', projectId)]);

  expect({
    quux: [...requests.quux].toSorted(),
    qux: [...requests.qux].toSorted(),
  }).toEqual({
    quux: paid('bar', env.LAB_IMAGE_MODEL),
    qux: paid('foo', 'corge'),
  });
}, 20_000);

test('a workspace without keys uses nothing of the first one or of the server', async () => {
  const requests: string[] = [];

  const respond: FauxResponseFactory = () => {
    requests.push('foo');

    return fauxAssistantMessage('foo');
  };

  const fetched = offline();

  await withoutOldKeys();

  const owner = await person();

  const projectId = await secondWorkspaceOf(owner);

  use(1, respond);
  use(2, respond);

  await connect(1, 'foo', 'exa-free');

  await credentials(2).modify(GATEWAY, async () => ({
    key: 'foo',
    type: 'api_key',
  }));

  const id = await chat(owner.headers, { content: 'foo', projectId });

  await credentials(2).delete(GATEWAY);

  requests.length = 0;

  const sent = await say(owner, id, 'foo');

  await settle(id);

  const conversation = (await harness().conversation(id, BACKGROUND_CONTEXT))!;

  await conversation.submit(
    { content: 'foo', type: 'input' },
    BACKGROUND_CONTEXT
  );

  await settle(id);

  const signal = AbortSignal.timeout(10_000);

  expect({
    available: await workspaceModels(2).getAvailable(),
    dictation: await dictationStatus(2),
    fetched: fetched.mock.calls,
    last: await lastMessage(id),
    sent,
    refused: [
      await refusal(askModel(owner.id, id, 'foo', signal)),
      await refusal(searchWeb(id, { query: 'foo' }, signal)),
      await refusal(
        searchPlaces(id, { limit: 1, query: 'foo' }, undefined, signal)
      ),
      await refusal(
        generateImage(id, { images: [], name: 'foo', prompt: 'foo' }, signal)
      ),
      await refusal(
        transcribe(
          { userId: owner.id, workspaceId: 2 },
          new File(['foo'], 'foo'),
          'audio/webm'
        )
      ),
    ],
    requests,
    usable: await usableModel(2, { id: model.modelId, provider: GATEWAY }),
  }).toEqual({
    available: [],
    dictation: { available: false, own: false },
    fetched: [],
    last: { error: 'Provider is not configured: vercel-ai-gateway', text: '' },
    refused: [
      'Add a provider in settings to start chatting',
      "Web search isn't set up. The user can add a search provider in Settings → Providers.",
      "Maps aren't set up. The user can add a Geoapify key in Settings → Providers.",
      "Image generation isn't set up. The user can add a Vercel AI Gateway key in Settings → Providers.",
      'Dictation needs a speech server or a Vercel AI Gateway key. The admin can add one in Settings → Providers.',
    ],
    requests: [],
    sent: {
      body: { error: 'Add a provider in settings to start chatting' },
      status: 400,
    },
    usable: undefined,
  });
});

test('an answer cut off by a restart carries on with its own workspace’s key', async () => {
  const requests: string[] = [];

  const arrived = {
    quux: Promise.withResolvers<void>(),
    qux: Promise.withResolvers<void>(),
  };

  const respond: FauxResponseFactory = async ({ messages }, options) => {
    if (textOf(messages, 'system') === templates.title) {
      return fauxAssistantMessage('foo');
    }

    const name = nameIn(textOf(messages, 'user'));

    const first = !requests.some((request) => request.startsWith(`${name}:`));

    requests.push(`${name}: ${options?.apiKey}`);

    if (first) {
      arrived[name].resolve();

      await new Promise((resolve) => {
        options?.signal?.addEventListener('abort', resolve);
      });
    }

    return fauxAssistantMessage(`${name} ${options?.apiKey}`);
  };

  offline();

  await withoutOldKeys();

  const [first, second] = await Promise.all([person(), person()]);

  const projectId = await secondWorkspaceOf(second);

  use(1, respond);
  use(2, respond);

  await Promise.all([connect(1, 'foo'), connect(2, 'bar')]);

  const ids = await Promise.all(
    [
      { content: 'qux', headers: first.headers },
      { content: 'quux', headers: second.headers, projectId },
    ].map(async ({ headers, ...body }) => {
      const created = await call(headers, 'POST', '/conversations', body);

      return toConversationId(created.body.id);
    })
  );

  await Promise.all([arrived.qux.promise, arrived.quux.promise]);

  await harness().close(BACKGROUND_CONTEXT);
  await openLabHarness();

  startPipelines();
  harness().resume();

  const answers = await Promise.all(
    ids.map(async (id) => {
      await settle(id);

      return lastMessage(id);
    })
  );

  expect({ answers, requests: requests.toSorted() }).toEqual({
    answers: [
      { error: undefined, text: 'qux foo' },
      { error: undefined, text: 'quux bar' },
    ],
    requests: ['quux: bar', 'quux: bar', 'qux: foo', 'qux: foo'],
  });
});

test('computers work only in the first workspace', async () => {
  offline();

  const owner = await person();

  const projectId = await secondWorkspaceOf(owner);

  useSandboxProvider(memoryProvider());

  onTestFinished(() => useSandboxProvider(undefined));

  await share(owner.headers);

  prompts.length = 0;

  script(
    toolCall('computer_move', { reason: 'foo', to: 'mac' }),
    toolCall('computer_move', { files: ['foo'], reason: 'foo', to: 'cloud' }),
    toolCall('sandbox_exec', { command: 'foo', sites: ['foo.com'] }),
    fauxAssistantMessage('foo')
  );

  const id = await chat(owner.headers, { content: 'foo', projectId });

  const noCloud = "The user's computer isn't set up.";

  const noMac = "Chats in this workspace can't use the user's Mac.";

  expect({
    first: await computersOf(1, owner.id),
    place: await chatPlace(id),
    prompt: prompts[0]?.sandbox,
    ran: await toolOutputs(owner.headers, id),
    refused: [
      await refusal(computerFor({ conversationId: id, place: 'cloud' })),
      await refusal(computerFor({ conversationId: id, place: 'mac' })),
    ],
    second: await computersOf(2, owner.id),
  }).toEqual({
    first: { cloud: true, local: false, mac },
    ran: [noMac, noCloud, noCloud],
    place: undefined,
    prompt: undefined,
    refused: [noCloud, noMac],
    second: { cloud: false, local: false, mac: undefined },
  });
});

test('a chat started in a project gets its model from the workspace of the project', async () => {
  const owner = await person();

  const projectId = await secondWorkspaceOf(owner);

  const [sonnet, haiku] = [
    { id: model.modelId, provider: GATEWAY },
    { id: 'anthropic/claude-haiku-5.5', provider: GATEWAY },
  ];

  const first = workspaceModels(1);

  const before = first.getProvider('local');

  first.setProvider(
    fauxProvider({ models: [{ id: 'foo' }], provider: 'local' }).provider
  );

  await saveWorkspace(1, { allowedModels: [haiku], defaultModel: haiku });
  await saveWorkspace(2, { defaultModel: sonnet });

  onTestFinished(async () => {
    first.setProvider(before!);

    await resetWorkspace();
  });

  async function start(chosen?: { id: string; provider: string }) {
    const { body, status } = await call(
      owner.headers,
      'POST',
      '/conversations',
      { content: 'foo', model: chosen, projectId }
    );

    if (status !== 201) {
      return { body, status };
    }

    await settle(body.id);

    const agent = await harness().snapshot(
      AgentDoc,
      toConversationId(body.id),
      BACKGROUND_CONTEXT
    );

    return agent?.model;
  }

  expect([
    await start(),
    await start(sonnet),
    await start({ id: 'foo', provider: 'local' }),
  ]).toEqual([
    model,
    model,
    {
      body: { error: 'This model isn’t available. Choose another one.' },
      status: 400,
    },
  ]);
});

test('a model must be one the workspace of the chat allows', async () => {
  const owner = await person();

  const { headers } = owner;

  const projectId = await secondWorkspaceOf(owner);

  const id = await chat(headers, { content: 'foo', projectId });

  const entryId = (await entries(headers, id)).at(-1)!.id;

  await saveWorkspace(2, {
    allowedModels: [{ id: 'anthropic/claude-haiku-5.5', provider: GATEWAY }],
  });

  onTestFinished(() => saveWorkspace(2, { allowedModels: null }));

  const other = { id: model.modelId, provider: GATEWAY };

  const branches = `/conversations/${id}/branches`;

  const refused = {
    body: { error: 'This model isn’t available. Choose another one.' },
    status: 400,
  };

  expect([
    await call(headers, 'PUT', `/conversations/${id}/model`, other),
    await call(headers, 'POST', `/conversations/${id}/retry`, { model: other }),
    await call(headers, 'POST', branches, {
      entryId,
      kind: 'retry',
      model: other,
    }),
    await call(headers, 'POST', branches, {
      content: 'foo',
      entryId,
      kind: 'side',
      model: other,
    }),
  ]).toEqual([refused, refused, refused, refused]);
});

test('a page is read with Exa only where the workspace has a key for it', async () => {
  const owner = await person();

  const projectId = await secondWorkspaceOf(owner);

  const ids = [
    await chat(owner.headers, { content: 'foo' }),
    await chat(owner.headers, { content: 'foo', projectId }),
  ];

  const keys: (string | null)[] = [];

  spyOn(pages, 'readPage').mockRejectedValue(new Error('bar'));

  spyOn(globalThis, 'fetch').mockImplementation((async (
    _: string | URL | Request,
    init?: RequestInit
  ): Promise<Response> => {
    keys.push(new Headers(init?.headers).get('x-api-key'));

    throw new Error('baz');
  }) as typeof fetch);

  async function readWith(workspaceId: number, key: string) {
    const store = credentials(workspaceId);

    await store.modify('exa', async () => ({ key, type: 'api_key' }));

    const outcomes: unknown[] = [];

    for (const id of ids) {
      const error = await refusal(
        fetchPage(id, { url: 'https://foo.test' }, undefined)
      );

      outcomes.push([error === 'bar', ...keys.splice(0)]);
    }

    await store.delete('exa');

    return outcomes;
  }

  expect([await readWith(1, 'foo'), await readWith(2, 'qux')]).toEqual([
    [[false, 'foo'], [true]],
    [[true], [false, 'qux']],
  ]);
});

test('runs and copies start with the default model of their workspace', async () => {
  const owner = await person();

  const projectId = await secondWorkspaceOf(owner);

  await saveWorkspace(2, {
    defaultModel: { id: 'anthropic/claude-haiku-5.5', provider: GATEWAY },
  });

  onTestFinished(() => saveWorkspace(2, { defaultModel: null }));

  script(
    toolCall('artifact_create', { content: 'foo', id: 'bar', title: 'Bar' }),
    fauxAssistantMessage('foo')
  );

  const id = await chat(owner.headers, { content: 'foo', projectId });

  const { body: copy } = await call(
    owner.headers,
    'POST',
    `/conversations/${id}/artifacts/bar/copy`
  );

  const [task] = await db
    .insert(schema.scheduledTask)
    .values({
      cron: '0 9 * * *',
      description: 'foo',
      nextRunAt: new Date(),
      ownerId: owner.id,
      prompt: 'foo',
      timezone: 'UTC',
      title: 'foo',
      workspaceId: 2,
    })
    .returning();

  await runTask(task!);

  const [ran] = await db
    .select({ id: schema.scheduledTask.conversationId })
    .from(schema.scheduledTask)
    .where(eq(schema.scheduledTask.id, task!.id));

  await settle(ran!.id!);

  const chosen = await Promise.all(
    [toConversationId(copy.id), ran!.id!].map((each) =>
      harness().snapshot(AgentDoc, each, BACKGROUND_CONTEXT)
    )
  );

  expect(chosen.map((agent) => agent?.model?.modelId)).toEqual([
    'anthropic/claude-haiku-5.5',
    'anthropic/claude-haiku-5.5',
  ]);
});

test('dictation is paid by its workspace', async () => {
  const workspaceId = await anotherWorkspace();

  const owner = await person();

  await join(owner.id);
  await connect(workspaceId, 'foo');

  const keys: (string | null)[] = [];

  spyOn(globalThis, 'fetch').mockImplementation((async (
    _: string | URL | Request,
    init?: RequestInit
  ) => {
    keys.push(new Headers(init?.headers).get('authorization'));

    return Response.json({ durationInSeconds: 1, text: 'bar' });
  }) as typeof fetch);

  const written = await dictate(
    owner.headers,
    'audio/webm',
    `/w/${workspaceId}`
  );

  const spent = await db
    .select({ workspaceId: schema.usageEvent.workspaceId })
    .from(schema.usageEvent)
    .where(eq(schema.usageEvent.ownerId, owner.id));

  const offered = async (path: string) =>
    (await call(owner.headers, 'GET', `${path}/dictation`)).body;

  expect({
    keys,
    offered: [await offered(''), await offered(`/w/${workspaceId}`)],
    spent,
    written,
  }).toEqual({
    keys: ['Bearer foo'],
    offered: [
      { available: false, own: false },
      { available: true, own: false },
    ],
    spent: [{ workspaceId }],
    written: [200, { text: 'bar' }],
  });
});

function loseDatabase() {
  const error = new DrizzleQueryError('foo', ['bar'], new Error('baz'));

  const reported = spyOn(reports, 'report').mockImplementation(() => undefined);

  const select = spyOn(db, 'select').mockImplementation(() => {
    throw error;
  });

  return { error, reported, restore: () => select.mockRestore() };
}

async function untouched(ownerId?: string) {
  const conversation = await harness().createConversation(
    { agent: await chosenChange(1), ownership: { kind: 'ownerless' } },
    BACKGROUND_CONTEXT
  );

  if (ownerId) {
    await db
      .insert(schema.conversation)
      .values({ id: conversation.id, ownerId, workspaceId: 1 });
  }

  return conversation;
}

const input = { content: 'foo', type: 'input' as const };

test('a chat keeps answering while its workspace can’t be looked up', async () => {
  const { headers } = await person();

  const id = await chat(headers, { content: 'foo' });

  const conversation = (await harness().conversation(id, BACKGROUND_CONTEXT))!;

  script(fauxAssistantMessage('bar'));

  const { restore } = loseDatabase();

  await conversation.submit(input, BACKGROUND_CONTEXT);
  await idle(id);

  restore();

  await settle(id);

  expect(await lastMessage(id)).toEqual({ error: undefined, text: 'bar' });
});

test('a chat not seen since a restart is tried again when its workspace can’t be looked up', async () => {
  const { id: ownerId } = await person();

  const conversation = await untouched(ownerId);

  const { id } = conversation;

  script(fauxAssistantMessage('bar'));

  const { error, reported, restore } = loseDatabase();

  await conversation.submit(input, BACKGROUND_CONTEXT);

  const failure = async (): Promise<string> => {
    const live = await harness().snapshot(LiveDoc, id, BACKGROUND_CONTEXT);

    if (live?.generation?.retry) {
      return live.generation.retry.error;
    }

    await Bun.sleep(5);

    return failure();
  };

  const failed = await failure();

  restore();

  await settle(id);

  expect({
    failed,
    last: await lastMessage(id),
    reported: reported.mock.calls.some(([reason]) => reason === error),
  }).toEqual({
    failed: 'Database connection lost while looking up this chat’s workspace.',
    last: { error: undefined, text: 'bar' },
    reported: true,
  });
});

test('a chat without an owner is refused at once', async () => {
  const conversation = await untouched();

  spyOn(reports, 'report').mockImplementation(() => undefined);

  await conversation.submit(input, BACKGROUND_CONTEXT);
  await settle(conversation.id);

  const { items } = await conversation.entries(
    { order: 'ascending' },
    10,
    undefined,
    BACKGROUND_CONTEXT
  );

  expect(
    items
      .flatMap((entry) => entry.model ?? [])
      .flatMap((message) =>
        message.role === 'assistant' ? [message.errorMessage] : []
      )
  ).toEqual(['Lab couldn’t look up this chat’s workspace.']);
});
