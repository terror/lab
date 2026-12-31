import {
  type Model,
  type ModelsStore,
  type ProviderStreams,
  type StreamOptions,
  createProvider,
} from '@earendil-works/pi-ai';
import { lazyStream } from '@earendil-works/pi-ai/api/lazy';
import { openAICompletionsApi } from '@earendil-works/pi-ai/api/openai-completions.lazy';
import { schema } from '@lab/db';
import { assertNever } from '@lab/protocol/assert';
import { SMALL_CONTEXT } from '@lab/protocol/failure';
import { LOCAL } from '@lab/protocol/local';
import { thinkingLevelSchema } from '@lab/protocol/schemas';
import { and, eq } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { db } from '../core/db';
import { NO_KEY, serverAddress, serverFetch } from '../core/own-servers';
import { within } from '../core/requests';
import { env } from '../env';

export const LOCAL_EXAMPLE = 'http://localhost:11434';

const TIMEOUT_MS = 5_000;

const LOAD_TIMEOUT_MS = 300_000;

const NEARBY_MS = 500;

const USUAL_PORTS = [11_434, 1234, 9931, 8080];

const ASSUMED_CONTEXT = 32_768;

const MIN_CONTEXT = 32_000;

const MAX_OUTPUT = 32_768;

const KEPT_LOADED_SECONDS = 3_600;

const table = schema.providerCredential;

type LocalModel = Model<'openai-completions'>;

const savedList = z.array(
  z.looseObject({
    api: z.literal('openai-completions'),
    baseUrl: z.string(),
    compat: z
      .looseObject({
        maxTokensField: z.literal('max_tokens'),
        supportsDeveloperRole: z.boolean(),
        supportsMidConvoSystemMessages: z.boolean().optional(),
        supportsReasoningEffort: z.boolean(),
        supportsStore: z.boolean(),
      })
      .optional(),
    contextWindow: z.number(),
    cost: z.object({
      cacheRead: z.number(),
      cacheWrite: z.number(),
      input: z.number(),
      output: z.number(),
    }),
    id: z.string(),
    input: z.array(z.enum(['image', 'text'])),
    maxTokens: z.number(),
    name: z.string(),
    provider: z.string(),
    reasoning: z.boolean(),
    thinkingLevelMap: z
      .partialRecord(thinkingLevelSchema, z.string().nullable())
      .optional(),
  })
) satisfies z.ZodType<LocalModel[]>;

function readModels(value: unknown) {
  return savedList.safeParse(value).data;
}

type Window =
  | { kind: 'assumed'; load?: () => Promise<unknown>; size: number }
  | { kind: 'measured'; size: number };

type Found = Pick<LocalModel, 'id'> &
  Partial<Pick<LocalModel, 'name' | 'thinkingLevelMap'>> & {
    appends?: boolean;
    images: boolean;
    unloads?: Date;
    window: Window;
  };

type Ask = (path: string, load?: { model: string }) => Promise<unknown>;

const count = z.number().int().positive();

const openAiModels = z.object({
  data: z.array(
    z.object({
      architecture: z
        .object({
          input_modalities: z.array(z.string()).default([]),
          output_modalities: z.array(z.string()).default(['text']),
        })
        .nullish(),
      context_length: count.nullish(),
      id: z.string(),
      max_model_len: count.nullish(),
      meta: z.object({ n_ctx: count.nullish() }).nullish(),
    })
  ),
});

const llamaProps = z.object({ chat_template: z.string() });

const lmStudioModels = z.object({
  models: z.array(
    z.object({
      capabilities: z.object({ vision: z.boolean().default(false) }).nullish(),
      display_name: z.string(),
      key: z.string(),
      loaded_instances: z.array(
        z.object({ config: z.object({ context_length: count }) })
      ),
      max_context_length: count.nullish(),
      type: z.string(),
    })
  ),
});

const ollamaModels = z.object({
  models: z.array(
    z.object({
      capabilities: z.array(z.string()),
      details: z.object({ context_length: count.nullish() }),
      digest: z.string(),
      name: z.string(),
      remote_host: z.string().optional(),
    })
  ),
});

const ollamaDetails = z.object({
  thinking: z
    .object({ values: z.array(z.union([z.boolean(), z.string()])) })
    .nullish(),
});

const ollamaLoaded = z.object({
  models: z.array(
    z.object({
      context_length: count,
      expires_at: z.coerce.date().optional(),
      name: z.string(),
    })
  ),
});

type Server =
  | ({ kind: 'lmstudio' } & z.infer<typeof lmStudioModels>)
  | ({ kind: 'ollama' } & z.infer<typeof ollamaModels>)
  | ({ kind: 'openai' } & z.infer<typeof openAiModels>);

function windowOf(
  size: number | undefined,
  limit?: number | null,
  load?: () => Promise<unknown>
): Window {
  if (size) {
    return { kind: 'measured', size };
  }

  return {
    kind: 'assumed',
    load,
    size: Math.min(limit ?? ASSUMED_CONTEXT, ASSUMED_CONTEXT),
  };
}

function fromLmStudio({ models }: z.infer<typeof lmStudioModels>): Found[] {
  return models
    .filter(({ type }) => type === 'llm')
    .map((model) => ({
      id: model.key,
      images: model.capabilities?.vision ?? false,
      name: model.display_name,
      window: windowOf(
        model.loaded_instances[0]?.config.context_length,
        model.max_context_length
      ),
    }));
}

type Thinking = NonNullable<LocalModel['thinkingLevelMap']>;

const levels = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const;

const switched: Thinking = {
  high: 'high',
  low: null,
  medium: null,
  minimal: null,
  off: 'none',
};

const thinkers = new Map<string, Thinking>();

async function thinkingOf(ask: Ask, name: string, digest: string) {
  const known = thinkers.get(digest);

  if (known) {
    return known;
  }

  const shown = await ask('/api/show', { model: name })
    .then((body) => ollamaDetails.parse(body))
    .catch(() => undefined);

  const values = shown?.thinking?.values;

  const named = levels.filter((level) => values?.includes(level));

  const thinking: Thinking =
    values && named.length > 0
      ? {
          ...Object.fromEntries(
            levels.map((level) => [level, named.includes(level) ? level : null])
          ),
          off:
            values.includes(false) || values.includes('none') ? 'none' : null,
        }
      : switched;

  if (shown) {
    thinkers.set(digest, thinking);
  }

  return thinking;
}

async function fromOllama(
  ask: Ask,
  { models }: z.infer<typeof ollamaModels>
): Promise<Found[]> {
  const loaded = ollamaLoaded.parse(await ask('/api/ps'));

  const running = new Map(loaded.models.map((model) => [model.name, model]));

  const usable = models.filter(
    ({ capabilities, remote_host }) =>
      !remote_host && capabilities.includes('tools')
  );

  return Promise.all(
    usable.map(async ({ capabilities, details, digest, name }) => ({
      appends: true,
      id: name,
      images: capabilities.includes('vision'),
      ...(capabilities.includes('thinking') && {
        thinkingLevelMap: await thinkingOf(ask, name, digest),
      }),
      unloads: running.get(name)?.expires_at,
      window: windowOf(
        running.get(name)?.context_length,
        details.context_length,
        () => ask('/api/generate', { model: name })
      ),
    }))
  );
}

async function fromOpenAi(
  ask: Ask,
  { data }: z.infer<typeof openAiModels>
): Promise<Found[]> {
  const props = llamaProps.safeParse(
    await ask('/props').catch(() => undefined)
  );

  const thinks = props.data?.chat_template.includes('enable_thinking');

  return data
    .filter(
      ({ architecture }) =>
        !architecture || architecture.output_modalities.includes('text')
    )
    .map(({ architecture, context_length, id, max_model_len, meta }) => {
      const windows = [context_length, max_model_len, meta?.n_ctx].filter(
        (window) => typeof window === 'number'
      );

      return {
        id,
        images: architecture?.input_modalities.includes('image') ?? false,
        ...(thinks && { thinkingLevelMap: switched }),
        window: windowOf(windows.length > 0 ? Math.min(...windows) : undefined),
      };
    });
}

function unknownPath(error: unknown) {
  if (
    error instanceof SyntaxError ||
    (error instanceof HTTPException && Number(error.cause) < 500)
  ) {
    return undefined;
  }

  throw error;
}

async function identify(ask: Ask): Promise<Server> {
  const listed = openAiModels.parse(await ask('/v1/models'));

  const described = listed.data.some(
    ({ context_length, max_model_len, meta }) =>
      context_length ?? max_model_len ?? meta?.n_ctx
  );

  if (described) {
    return { kind: 'openai', ...listed };
  }

  const lmStudio = lmStudioModels.safeParse(
    await ask('/api/v1/models').catch(unknownPath)
  );

  if (lmStudio.success) {
    return { kind: 'lmstudio', ...lmStudio.data };
  }

  const ollama = ollamaModels.safeParse(
    await ask('/api/tags').catch(unknownPath)
  );

  return ollama.success
    ? { kind: 'ollama', ...ollama.data }
    : { kind: 'openai', ...listed };
}

async function find(ask: Ask): Promise<Found[]> {
  const server = await identify(ask);

  switch (server.kind) {
    case 'lmstudio':
      return fromLmStudio(server);
    case 'ollama':
      return fromOllama(ask, server);
    case 'openai':
      return fromOpenAi(ask, server);
    default:
      return assertNever(server);
  }
}

function localAddress(value: string) {
  return serverAddress(value, LOCAL_EXAMPLE).replace(/\/+v1$/, '');
}

function asker(address: string, key: string, signal?: AbortSignal): Ask {
  return async (path, load) => {
    const response = await serverFetch(`${address}${path}`, {
      headers: key === NO_KEY ? {} : { authorization: `Bearer ${key}` },
      signal: within(load ? LOAD_TIMEOUT_MS : TIMEOUT_MS, signal),
      ...(load && {
        body: JSON.stringify({ ...load, stream: false }),
        method: 'POST',
      }),
    });

    if (!response.ok) {
      throw new HTTPException(400, {
        cause: response.status,
        message: [401, 403].includes(response.status)
          ? 'This server needs a valid API key'
          : `This server answered with an error (${response.status})`,
      });
    }

    return response.json();
  };
}

async function discover(
  address: string,
  key: string,
  signal: AbortSignal,
  known: readonly LocalModel[] = []
): Promise<LocalModel[]> {
  const found = await find(asker(address, key, signal));

  const baseUrl = `${address}/v1`;

  const windows = new Map(
    known
      .filter((model) => model.baseUrl === baseUrl)
      .map(({ contextWindow, id }) => [id, contextWindow])
  );

  return found.map((model) => {
    const { appends, id, images, name = id, thinkingLevelMap, window } = model;

    const reasoning = thinkingLevelMap !== undefined;

    const contextWindow =
      (window.kind === 'assumed' ? windows.get(id) : undefined) ?? window.size;

    return {
      api: 'openai-completions',
      baseUrl,
      compat: {
        maxTokensField: 'max_tokens',
        supportsDeveloperRole: false,
        ...(appends && { supportsMidConvoSystemMessages: true }),
        supportsReasoningEffort: reasoning,
        supportsStore: false,
      },
      contextWindow,
      cost: { cacheRead: 0, cacheWrite: 0, input: 0, output: 0 },
      id,
      input: images ? ['text', 'image'] : ['text'],
      maxTokens: Math.min(contextWindow, MAX_OUTPUT),
      name,
      provider: LOCAL,
      reasoning,
      ...(reasoning && { thinkingLevelMap }),
    };
  });
}

type Refresh = () => Promise<void>;

function keptLoaded(unloads: Date | undefined) {
  return unloads && unloads.getTime() < Date.now() + KEPT_LOADED_SECONDS * 1000
    ? { samplingParams: { keep_alive: KEPT_LOADED_SECONDS } }
    : {};
}

async function fitted<T extends Model<string>>(
  model: T,
  refresh: Refresh,
  { apiKey = NO_KEY, signal }: StreamOptions = {}
): Promise<T> {
  const ask = asker(localAddress(model.baseUrl), apiKey, signal);

  const look = async () => (await find(ask)).find(({ id }) => id === model.id);

  const listed = await look().catch(() => undefined);

  const found =
    listed?.window.kind === 'assumed' && listed.window.load
      ? await listed.window
          .load()
          .then(look)
          .catch(() => listed)
      : listed;

  const contextWindow =
    found?.window.kind === 'measured' ? found.window.size : model.contextWindow;

  if (contextWindow !== model.contextWindow) {
    await refresh();
  }

  if (contextWindow < MIN_CONTEXT) {
    throw new Error(SMALL_CONTEXT);
  }

  return {
    ...model,
    ...keptLoaded(found?.unloads),
    contextWindow,
    maxTokens: Math.min(contextWindow, MAX_OUTPUT),
  };
}

function streams(refresh: Refresh): ProviderStreams {
  const api = openAICompletionsApi();

  const fetch = serverFetch as typeof globalThis.fetch;

  return {
    stream: (model, context, options) =>
      lazyStream(
        model,
        async () =>
          api.stream(await fitted(model, refresh, options), context, {
            ...options,
            fetch,
          }),
        undefined,
        options?.signal
      ),
    streamSimple: (model, context, options) =>
      lazyStream(
        model,
        async () =>
          api.streamSimple(await fitted(model, refresh, options), context, {
            ...options,
            fetch,
          }),
        undefined,
        options?.signal
      ),
  };
}

export async function nearbyServer(ports = USUAL_PORTS) {
  if (!env.LAB_LOCALHOST) {
    return undefined;
  }

  const found = await Promise.all(
    ports.map(async (port) => {
      const address = `http://localhost:${port}`;

      const ask = asker(
        localAddress(address),
        NO_KEY,
        AbortSignal.timeout(NEARBY_MS)
      );

      return ask('/v1/models').then(
        (body) => (openAiModels.safeParse(body).success ? address : undefined),
        () => undefined
      );
    })
  );

  return found.find((address) => address !== undefined);
}

export async function checkLocal(value: string, key: string) {
  const address = localAddress(value);

  const models = await discover(
    address,
    key,
    AbortSignal.timeout(TIMEOUT_MS)
  ).catch((error: unknown) => {
    if (error instanceof HTTPException) {
      throw error;
    }

    throw new HTTPException(400, {
      message: `Couldn’t reach a model server at ${address}`,
    });
  });

  if (models.length === 0) {
    throw new HTTPException(400, {
      message: 'This server has no models that can use tools',
    });
  }

  return address;
}

export function localProvider(refresh: Refresh) {
  return createProvider({
    api: streams(refresh),
    auth: {
      apiKey: {
        name: 'Local models',
        resolve: async ({ credential }) =>
          credential?.env?.address
            ? {
                auth: { apiKey: credential.key ?? NO_KEY },
                env: credential.env,
              }
            : undefined,
      },
    },
    fetchModels: async ({ credential, signal, stored }) =>
      credential?.type === 'api_key' && credential.env?.address
        ? discover(
            credential.env.address,
            credential.key ?? NO_KEY,
            signal,
            readModels(stored?.models)
          )
        : [],
    id: LOCAL,
    models: [],
    name: 'Local models',
  });
}

export function savedModels(workspaceId: number): ModelsStore {
  const saved = (providerId: string) =>
    and(eq(table.workspaceId, workspaceId), eq(table.providerId, providerId));

  return {
    delete: async (providerId) => {
      await db.update(table).set({ models: null }).where(saved(providerId));
    },
    read: async (providerId) => {
      const [row] = await db
        .select({ models: table.models })
        .from(table)
        .where(saved(providerId));

      const models = readModels(row?.models);

      return models && { models };
    },
    write: async (providerId, { models }) => {
      await db.update(table).set({ models }).where(saved(providerId));
    },
  };
}
