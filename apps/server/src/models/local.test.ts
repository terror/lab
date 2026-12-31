import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Api, Model } from '@earendil-works/pi-ai';
import { getSupportedThinkingLevels } from '@earendil-works/pi-ai/models';
import { AgentDoc } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import type { RunEnding } from '@lab/protocol/schemas';
import { expect, onTestFinished, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signInAdmin } from '../../test/auth';
import {
  anotherWorkspace,
  call,
  chat,
  create,
  entries,
} from '../../test/client';
import { chatFailure } from '../chats/ending';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { env } from '../env';
import { nearbyServer, savedModels } from './local';
import {
  defaultLevel,
  defaultModel,
  models,
  refreshLocal,
  requireDefaultModel,
  saveWorkspace,
  setDefaultModel,
} from './models';

type Answers = Record<string, unknown>;

function serve(answers: Answers, key?: string) {
  const server = Bun.serve({
    fetch: (request) => {
      if (key && request.headers.get('authorization') !== `Bearer ${key}`) {
        return new Response(null, { status: 401 });
      }

      const answer = answers[new URL(request.url).pathname];

      return answer
        ? Response.json(answer)
        : new Response(null, { status: 404 });
    },
    hostname: '127.0.0.1',
    port: 0,
  });

  onTestFinished(() => server.stop(true));

  return server.url.origin;
}

async function connect(headers: Headers, address: string, apiKey?: string) {
  onTestFinished(async () => {
    await call(headers, 'DELETE', '/providers/local');
  });

  return call(headers, 'PUT', '/providers/local', {
    method: 'api_key',
    settings: { address },
    ...(apiKey && { apiKey }),
  });
}

function appends({ compat }: Model<Api>) {
  return Boolean(
    compat &&
    'supportsMidConvoSystemMessages' in compat &&
    compat.supportsMidConvoSystemMessages
  );
}

function found() {
  return models.getModels('local').map((model) => ({
    appends: appends(model),
    contextWindow: model.contextWindow,
    defaultLevel: defaultLevel(model),
    id: model.id,
    images: model.input.includes('image'),
    levels: getSupportedThinkingLevels(model).map(String),
    name: model.name,
  }));
}

function windows() {
  return found().map(({ contextWindow }) => contextWindow);
}

const listed = { data: [{ id: 'foo' }] };

const model: ReturnType<typeof found>[number] = {
  appends: false,
  contextWindow: 32_768,
  defaultLevel: 'off',
  id: 'foo',
  images: false,
  levels: ['off'],
  name: 'foo',
};

test('each kind of server is asked what its models can do', async () => {
  const headers = await signInAdmin();

  async function check(answers: Answers, expected: ReturnType<typeof found>) {
    expect({
      connected: await connect(headers, `${serve(answers)}/v1/`),
      found: found(),
    }).toEqual({ connected: { body: null, status: 204 }, found: expected });
  }

  await check({ '/v1/models': listed }, [model]);

  await check(
    {
      '/v1/models': {
        data: [
          {
            architecture: {
              input_modalities: ['text', 'image'],
              output_modalities: ['text'],
            },
            context_length: 8192,
            id: 'foo',
            meta: { n_ctx: 4096 },
          },
          { architecture: { output_modalities: ['audio'] }, id: 'bar' },
          { id: 'baz', max_model_len: 65_536, meta: null },
        ],
      },
    },
    [
      { ...model, contextWindow: 4096, images: true },
      { ...model, contextWindow: 65_536, id: 'baz', name: 'baz' },
    ]
  );

  await check(
    {
      '/api/v1/models': {
        models: [
          {
            capabilities: { vision: true },
            display_name: 'Foo',
            key: 'foo',
            loaded_instances: [{ config: { context_length: 65_536 } }],
            max_context_length: 262_144,
            type: 'llm',
          },
          {
            display_name: 'Bar',
            key: 'bar',
            loaded_instances: [],
            max_context_length: 262_144,
            type: 'llm',
          },
          {
            display_name: 'Baz',
            key: 'baz',
            loaded_instances: [],
            type: 'embedding',
          },
        ],
      },
      '/v1/models': listed,
    },
    [
      { ...model, contextWindow: 65_536, images: true, name: 'Foo' },
      { ...model, id: 'bar', name: 'Bar' },
    ]
  );

  await check(
    {
      '/api/ps': { models: [{ context_length: 65_536, name: 'foo' }] },
      '/api/tags': {
        models: [
          {
            capabilities: ['completion', 'tools', 'thinking', 'vision'],
            details: { context_length: 262_144 },
            digest: 'foo',
            name: 'foo',
          },
          {
            capabilities: ['completion', 'tools'],
            details: { context_length: 8192 },
            digest: 'bar',
            name: 'bar',
          },
          {
            capabilities: ['completion'],
            details: {},
            digest: 'baz',
            name: 'baz',
          },
          {
            capabilities: ['completion', 'tools'],
            details: {},
            digest: 'qux',
            name: 'qux',
            remote_host: 'https://foo.test',
          },
        ],
      },
      '/api/show': { thinking: { values: ['low', 'xhigh'] } },
      '/v1/models': listed,
    },
    [
      {
        ...model,
        appends: true,
        contextWindow: 65_536,
        defaultLevel: 'low',
        images: true,
        levels: ['low', 'xhigh'],
      },
      { ...model, appends: true, contextWindow: 8192, id: 'bar', name: 'bar' },
    ]
  );

  await check(
    {
      '/api/ps': { models: [] },
      '/api/show': { thinking: { values: [false, true] } },
      '/api/tags': {
        models: [
          {
            capabilities: ['thinking', 'tools'],
            details: {},
            digest: 'bob',
            name: 'foo',
          },
          {
            capabilities: ['thinking', 'tools'],
            details: {},
            digest: 'bob',
            name: 'gemma4',
          },
        ],
      },
      '/v1/models': listed,
    },
    [
      { ...model, appends: true, levels: ['off', 'high'] },
      {
        ...model,
        appends: true,
        defaultLevel: 'high',
        id: 'gemma4',
        levels: ['off', 'high'],
        name: 'gemma4',
      },
    ]
  );
});

test('a server Lab cannot use is not saved', async () => {
  const headers = await signInAdmin();

  async function check(address: string, error: string, apiKey?: string) {
    expect(await connect(headers, address, apiKey)).toEqual({
      body: { error },
      status: 400,
    });
  }

  await check('ftp://foo', 'Enter an address like http://localhost:11434');

  await check(
    'http://169.254.169.254',
    'Couldn’t reach a model server at http://169.254.169.254'
  );

  await check(
    serve({ '/v1/models': listed }, 'foo'),
    'This server needs a valid API key',
    'bar'
  );

  await check(serve({}), 'This server answered with an error (404)');

  await check(
    serve({ '/v1/models': { data: [] } }),
    'This server has no models that can use tools'
  );

  const { body } = await call(headers, 'GET', '/providers');

  expect(
    body.providers.find(({ id }: { id: string }) => id === 'local')
  ).toEqual({
    configured: false,
    fields: [
      {
        id: 'address',
        label: 'Address',
        placeholder: 'http://localhost:11434',
        secret: false,
      },
      { id: 'apiKey', label: 'API key', optional: true, secret: true },
    ],
    id: 'local',
    kind: 'model',
    kindLabel: 'Models',
    name: 'Local models',
  });
});

test('saved models Lab can no longer read count as missing', async () => {
  const headers = await signInAdmin();

  await connect(headers, serve({ '/v1/models': listed }));

  const table = schema.providerCredential;

  const saved = await savedModels(1).read('local');

  await db
    .update(table)
    .set({ models: [{ id: 'foo' }] })
    .where(eq(table.providerId, 'local'));

  expect([
    saved?.models.map(({ id }) => id),
    await savedModels(1).read('local'),
  ]).toEqual([['foo'], undefined]);
});

test('a chat is answered by a local model, which stays its model while the server is off', async () => {
  const headers = await signInAdmin();

  const bodies: Record<string, unknown>[] = [];

  const server = Bun.serve({
    fetch: async (request) => {
      if (new URL(request.url).pathname !== '/v1/chat/completions') {
        return Response.json({ data: [{ id: 'foo', max_model_len: 100_000 }] });
      }

      bodies.push((await request.json()) as Record<string, unknown>);

      return new Response(
        [
          { choices: [{ delta: { content: 'bar' }, index: 0 }] },
          { choices: [{ delta: {}, finish_reason: 'stop', index: 0 }] },
        ]
          .map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`)
          .concat('data: [DONE]\n\n')
          .join(''),
        { headers: { 'content-type': 'text/event-stream' } }
      );
    },
    hostname: '127.0.0.1',
    port: 0,
  });

  onTestFinished(() => server.stop(true));

  await connect(headers, server.url.origin);

  const id = await chat(headers, {
    content: 'baz',
    model: { id: 'foo', provider: 'local' },
  });

  const answer = (await entries(headers, id)).findLast(
    ({ model: said }) => said?.[0]?.role === 'assistant'
  );

  await server.stop(true);
  await refreshLocal();

  const agent = await harness().snapshot(AgentDoc, id, BACKGROUND_CONTEXT);

  expect({
    answer: answer?.model?.[0]?.content,
    found: found().map(({ id: name }) => name),
    model: agent?.model,
    sent: Object.keys(bodies.find((body) => 'tools' in body) ?? {}).toSorted(),
  }).toEqual({
    answer: [{ text: 'bar', type: 'text' }],
    found: ['foo'],
    model: { modelId: 'foo', provider: 'local' },
    sent: [
      'max_tokens',
      'messages',
      'model',
      'stream',
      'stream_options',
      'tools',
    ],
  });
});

test('an Ollama model is loaded to see whether Lab fits in it', async () => {
  const headers = await signInAdmin();

  async function check(
    window: number,
    expected: { answered: boolean; failure: RunEnding; windows: number[] }
  ) {
    const asked = new Set<string>();

    let loaded = false;

    const server = Bun.serve({
      fetch: (request) => {
        const { pathname } = new URL(request.url);

        asked.add(pathname);
        loaded ||= pathname === '/api/generate';

        switch (pathname) {
          case '/api/ps':
            return Response.json({
              models: loaded ? [{ context_length: window, name: 'foo' }] : [],
            });
          case '/api/tags':
            return Response.json({
              models: [
                {
                  capabilities: ['tools'],
                  details: { context_length: 262_144 },
                  digest: 'foo',
                  name: 'foo',
                },
              ],
            });
          case '/v1/models':
            return Response.json({ data: [{ id: 'foo' }] });
          case '/v1/chat/completions':
            return new Response(null, { status: 400 });
          default:
            return Response.json({});
        }
      },
      hostname: '127.0.0.1',
      port: 0,
    });

    onTestFinished(() => server.stop(true));

    await connect(headers, server.url.origin);

    const id = await chat(headers, {
      content: 'bar',
      model: { id: 'foo', provider: 'local' },
    });

    const before = windows();

    loaded = false;

    await refreshLocal();

    expect({
      answered: asked.has('/v1/chat/completions'),
      failure: await chatFailure(id),
      windows: [...before, ...windows()],
    }).toEqual(expected);
  }

  await check(4096, {
    answered: false,
    failure: 'small_context',
    windows: [4096, 4096],
  });

  await check(65_536, {
    answered: true,
    failure: 'model_error',
    windows: [65_536, 65_536],
  });
});

function ollama(contextWindow?: number): Answers {
  return {
    '/api/ps': {
      models: contextWindow
        ? [{ context_length: contextWindow, name: 'foo' }]
        : [],
    },
    '/api/tags': {
      models: [
        {
          capabilities: ['tools'],
          details: {},
          digest: 'foo',
          name: 'foo',
        },
      ],
    },
    '/v1/models': { data: [{ id: 'foo' }, { id: 'bar' }] },
  };
}

test('models stay as they were while Ollama can’t describe them', async () => {
  const answers = ollama(4096);

  await connect(await signInAdmin(), serve(answers));

  delete answers['/api/ps'];

  await refreshLocal();

  expect(found()).toEqual([{ ...model, appends: true, contextWindow: 4096 }]);
});

test('a chat is answered when Ollama can’t say how a model it loaded fits', async () => {
  const headers = await signInAdmin();

  const asked = new Set<string>();

  const answers = {
    ...ollama(),
    get '/api/generate'() {
      asked.add('load');
      Object.assign(answers, { '/v1/models': undefined });

      return {};
    },
    get '/v1/chat/completions'() {
      asked.add('answer');

      return undefined;
    },
  };

  await connect(headers, serve(answers));

  const id = await chat(headers, {
    content: 'bar',
    model: { id: 'foo', provider: 'local' },
  });

  expect([await chatFailure(id), asked]).toEqual([
    'missing_model',
    new Set(['load', 'answer']),
  ]);
});

test('Ollama keeps a model for an hour unless it already keeps it longer', async () => {
  const headers = await signInAdmin();

  async function check(minutes: number, expected: unknown) {
    const kept: unknown[] = [];

    const answers: Answers = {
      ...ollama(65_536),
      '/api/ps': {
        models: [
          {
            context_length: 65_536,
            expires_at: new Date(Date.now() + minutes * 60_000),
            name: 'foo',
          },
        ],
      },
    };

    const server = Bun.serve({
      fetch: async (request) => {
        const { pathname } = new URL(request.url);

        if (pathname !== '/v1/chat/completions') {
          return Response.json(answers[pathname] ?? {});
        }

        kept.push(((await request.json()) as Answers)['keep_alive']);

        return new Response(null, { status: 400 });
      },
      hostname: '127.0.0.1',
      port: 0,
    });

    onTestFinished(() => server.stop(true));

    await connect(headers, server.url.origin);

    await chat(headers, {
      content: 'bar',
      model: { id: 'foo', provider: 'local' },
    });

    expect(new Set(kept)).toEqual(new Set([expected]));
  }

  await check(5, 3_600);
  await check(120, undefined);
});

test('a chat leaves its local model only for one you choose', async () => {
  const headers = await signInAdmin();

  const window = { max_model_len: 100_000 };

  const listing = { data: [{ id: 'foo', ...window }] };

  const address = serve({ '/v1/models': listing });

  await connect(headers, address);

  const id = await chat(headers, {
    content: 'bar',
    model: { id: 'foo', provider: 'local' },
  });

  const say = () =>
    call(headers, 'POST', `/conversations/${id}/messages`, { content: 'baz' });

  await setDefaultModel(1, { id: 'foo', provider: 'local' });

  onTestFinished(async () => {
    await saveWorkspace(1, { defaultModel: null });
  });

  listing.data = [{ id: 'bar', ...window }];

  await refreshLocal();

  const next = (await defaultModel(1))?.model.id;

  await call(headers, 'DELETE', '/providers/local');

  const refused = await say();

  const { model: hosted } = await requireDefaultModel(1);

  await call(headers, 'PUT', `/conversations/${id}/model`, {
    id: hosted.id,
    provider: hosted.provider,
  });

  expect({ next, refused, sent: (await say()).status }).toEqual({
    next: 'bar',
    refused: {
      body: {
        error:
          'This chat’s local model is no longer available. Choose another model to continue.',
      },
      status: 409,
    },
    sent: 202,
  });
});

test('a model without a chosen level gets its own, not the one before it', async () => {
  const headers = await signInAdmin();

  await connect(
    headers,
    serve({
      '/api/ps': { models: [] },
      '/api/tags': {
        models: [
          {
            capabilities: ['thinking', 'tools'],
            details: {},
            digest: 'gemma4',
            name: 'gemma4',
          },
        ],
      },
      '/v1/models': listed,
    })
  );

  const id = await create(headers);

  async function levelOf(key: { id: string; provider: string }) {
    await call(headers, 'PUT', `/conversations/${id}/model`, key);

    const agent = await harness().snapshot(AgentDoc, id, BACKGROUND_CONTEXT);

    return agent?.thinkingLevel;
  }

  const { model: hosted } = await requireDefaultModel(1);

  expect([
    await levelOf({ id: 'gemma4', provider: 'local' }),
    await levelOf({ id: hosted.id, provider: hosted.provider }),
  ]).toEqual(['high', undefined]);
});

test('a server on the usual ports of this computer is found', async () => {
  const { port } = new URL(serve({ '/v1/models': { data: [] } }));

  const other = new URL(serve({ '/v1/models': { foo: 'bar' } })).port;

  const outside = await nearbyServer([Number(port)]);

  Object.assign(env, { LAB_LOCALHOST: '127.0.0.1' });

  onTestFinished(() => {
    Object.assign(env, { LAB_LOCALHOST: undefined });
  });

  expect({
    inside: await nearbyServer([Number(other), Number(port)]),
    outside,
  }).toEqual({ inside: `http://localhost:${port}`, outside: undefined });
});

test('another workspace’s saved models are never read or changed here', async () => {
  const workspaceId = await anotherWorkspace();

  const where = eq(schema.providerCredential.providerId, 'plugh');

  const kept = async () => {
    const [row] = await db
      .select({ models: schema.providerCredential.models })
      .from(schema.providerCredential)
      .where(where);

    return row?.models;
  };

  await db.insert(schema.providerCredential).values({
    credential: 'foo',
    models: [],
    providerId: 'plugh',
    workspaceId,
  });

  const read = await savedModels(1).read('plugh');

  await savedModels(1).write('plugh', {
    models: [{ id: 'foo' } as Model<Api>],
  });

  const written = await kept();

  await savedModels(1).delete('plugh');

  expect({ deleted: await kept(), read, written }).toEqual({
    deleted: [],
    read: undefined,
    written: [],
  });

  await db.delete(schema.providerCredential).where(where);
});
