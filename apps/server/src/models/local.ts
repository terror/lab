import {
  type Model,
  type ModelsStore,
  type ProviderStreams,
  createProvider,
} from '@earendil-works/pi-ai';
import { openAICompletionsApi } from '@earendil-works/pi-ai/api/openai-completions.lazy';
import { schema } from '@lab/db';
import { eq } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { guardedFetch, isLinkLocal } from '../core/addresses';
import { db } from '../core/db';

export const LOCAL = 'local';

export const NO_KEY = 'none';

const TIMEOUT_MS = 5_000;

const ASSUMED_CONTEXT = 32_768;

const MAX_OUTPUT = 32_768;

const table = schema.providerCredential;

type LocalModel = Model<'openai-completions'>;

type Found = Pick<LocalModel, 'contextWindow' | 'id'> &
  Partial<Pick<LocalModel, 'name' | 'reasoning'>> & { images: boolean };

type Ask = (path: string) => Promise<unknown>;

function localFetch(url: string | URL, init?: RequestInit) {
  return guardedFetch(url, init, isLinkLocal);
}

function streams(): ProviderStreams {
  const api = openAICompletionsApi();

  const fetch = localFetch as typeof globalThis.fetch;

  return {
    stream: (model, context, options) =>
      api.stream(model, context, { ...options, fetch }),
    streamSimple: (model, context, options) =>
      api.streamSimple(model, context, { ...options, fetch }),
  };
}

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
      name: z.string(),
      remote_host: z.string().optional(),
    })
  ),
});

const ollamaLoaded = z.object({
  models: z.array(z.object({ context_length: count, name: z.string() })),
});

function assumed(limit: number | null | undefined) {
  return Math.min(limit ?? ASSUMED_CONTEXT, ASSUMED_CONTEXT);
}

async function fromLmStudio(ask: Ask): Promise<Found[]> {
  const { models } = lmStudioModels.parse(await ask('/api/v1/models'));

  return models
    .filter(({ type }) => type === 'llm')
    .map((model) => ({
      contextWindow:
        model.loaded_instances[0]?.config.context_length ??
        assumed(model.max_context_length),
      id: model.key,
      images: model.capabilities?.vision ?? false,
      name: model.display_name,
    }));
}

async function fromOllama(ask: Ask): Promise<Found[]> {
  const [{ models }, loaded] = await Promise.all([
    ask('/api/tags').then((body) => ollamaModels.parse(body)),
    ask('/api/ps').then((body) => ollamaLoaded.parse(body)),
  ]);

  const windows = new Map(
    loaded.models.map(({ context_length, name }) => [name, context_length])
  );

  return models
    .filter(
      ({ capabilities, remote_host }) =>
        !remote_host && capabilities.includes('tools')
    )
    .map(({ capabilities, details, name }) => ({
      contextWindow: windows.get(name) ?? assumed(details.context_length),
      id: name,
      images: capabilities.includes('vision'),
      reasoning: capabilities.includes('thinking'),
    }));
}

function fromOpenAi({ data }: z.infer<typeof openAiModels>): Found[] {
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
        contextWindow:
          windows.length > 0 ? Math.min(...windows) : ASSUMED_CONTEXT,
        id,
        images: architecture?.input_modalities.includes('image') ?? false,
      };
    });
}

async function find(ask: Ask): Promise<Found[]> {
  const listed = openAiModels.parse(await ask('/v1/models'));

  const described = listed.data.some(
    ({ context_length, max_model_len, meta }) =>
      context_length ?? max_model_len ?? meta?.n_ctx
  );

  if (described) {
    return fromOpenAi(listed);
  }

  return fromLmStudio(ask)
    .catch(() => fromOllama(ask))
    .catch(() => fromOpenAi(listed));
}

export function localAddress(value: string) {
  const url = URL.parse(value.includes('://') ? value : `http://${value}`);

  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username) {
    throw new HTTPException(400, {
      message: 'Enter an address like http://localhost:11434',
    });
  }

  return `${url.origin}${url.pathname.replace(/\/+(v1\/*)?$/, '')}`;
}

export async function discover(
  address: string,
  key: string,
  signal: AbortSignal
): Promise<LocalModel[]> {
  const ask = async (path: string) => {
    const response = await localFetch(`${address}${path}`, {
      headers: key === NO_KEY ? {} : { authorization: `Bearer ${key}` },
      signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
    });

    if (!response.ok) {
      throw new HTTPException(400, {
        message: [401, 403].includes(response.status)
          ? 'This server needs a valid API key'
          : `This server answered with an error (${response.status})`,
      });
    }

    return response.json();
  };

  const found = await find(ask);

  return found.map(
    ({ contextWindow, id, images, name = id, reasoning = false }) => ({
      api: 'openai-completions',
      baseUrl: `${address}/v1`,
      compat: {
        maxTokensField: 'max_tokens',
        supportsDeveloperRole: false,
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
      ...(reasoning && { thinkingLevelMap: { off: 'none' } }),
    })
  );
}

export async function checkLocal(address: string, key: string) {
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
}

export const local = createProvider({
  api: streams(),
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
  fetchModels: async ({ credential, signal }) =>
    credential?.type === 'api_key' && credential.env?.address
      ? discover(credential.env.address, credential.key ?? NO_KEY, signal)
      : [],
  id: LOCAL,
  models: [],
  name: 'Local models',
});

export const savedModels: ModelsStore = {
  delete: async (providerId) => {
    await db
      .update(table)
      .set({ models: null })
      .where(eq(table.providerId, providerId));
  },
  read: async (providerId) => {
    const [row] = await db
      .select({ models: table.models })
      .from(table)
      .where(eq(table.providerId, providerId));

    return row?.models ? { models: row.models as LocalModel[] } : undefined;
  },
  write: async (providerId, { models }) => {
    await db
      .update(table)
      .set({ models })
      .where(eq(table.providerId, providerId));
  },
};
