import type {
  Api,
  Model,
  ModelThinkingLevel,
  MutableModels,
} from '@earendil-works/pi-ai';
import {
  clampThinkingLevel,
  getSupportedThinkingLevels,
} from '@earendil-works/pi-ai/models';
import { builtinModels } from '@earendil-works/pi-ai/providers/all';
import {
  type ConversationId,
  DEFAULT_HARNESS_IDENTITY,
} from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { LOCAL } from '@lab/protocol/local';
import type { modelKeySchema, modelSchema } from '@lab/protocol/schemas';
import { eq } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import type { z } from 'zod';

import { credentials } from '../core/credentials';
import { db } from '../core/db';
import { report } from '../core/report';
import { FIRST_WORKSPACE, workspaceOf } from '../core/workspaces';
import { env } from '../env';
import { localProvider, savedModels } from './local';
import { modelMaker, plainName } from './maker';

const REFRESH_MS = 30_000;

let refreshedAt = 0;

function withStrictChoice(model: Model<Api>): Model<Api> {
  return model.api === 'openai-responses' && model.id.startsWith('gpt-')
    ? { ...model, compat: { ...model.compat, supportsStrictMode: true } }
    : model;
}

function openModels(workspaceId: number) {
  const models = builtinModels({
    authContext: {
      env: async () => undefined,
      fileExists: async () => false,
    },
    credentials: credentials(workspaceId),
    identity: DEFAULT_HARNESS_IDENTITY,
    modelsStore: savedModels(workspaceId),
  });

  models.setProvider(
    localProvider(async () => {
      await models.refresh({ force: true, providers: [LOCAL] });
    })
  );

  for (const id of ['opencode', 'opencode-go']) {
    const provider = models.getProvider(id);

    if (provider) {
      models.setProvider({
        ...provider,
        getModels: () => provider.getModels().map(withStrictChoice),
      });
    }
  }

  return models;
}

const opened = new Map<number, MutableModels>();

export function workspaceModels(workspaceId: number) {
  const models = opened.get(workspaceId) ?? openModels(workspaceId);

  opened.set(workspaceId, models);

  return models;
}

export async function modelsFor(conversationId: ConversationId) {
  return workspaceModels(await workspaceOf(conversationId));
}

export const models = workspaceModels(FIRST_WORKSPACE);

export async function refreshLocal() {
  refreshedAt = Date.now();

  await models.refresh({ force: true, providers: [LOCAL] });
}

export async function restoreLocal() {
  await models.refresh({ allowNetwork: false, providers: [LOCAL] });
}

const unsupported = new Set([
  'amazon-bedrock',
  'azure',
  'cloudflare-ai-gateway',
  'cloudflare-workers-ai',
  'google-vertex',
]);

export function keyProviders() {
  return models
    .getProviders()
    .filter(({ auth, id }) => auth.apiKey && !unsupported.has(id))
    .toSorted((a, b) => a.name.localeCompare(b.name));
}

const unsetLevels: Partial<Record<string, ModelThinkingLevel>> = {
  'anthropic-messages': 'high',
  'google-generative-ai': 'minimal',
  [LOCAL]: 'low',
};

export function defaultLevel(model: Model<Api>) {
  const level = getSupportedThinkingLevels(model).includes('off')
    ? 'off'
    : (unsetLevels[model.provider === LOCAL ? LOCAL : model.api] ?? 'medium');

  return clampThinkingLevel(model, level);
}

function providerName(id: string) {
  return models.getProvider(id)?.name ?? id;
}

const collator = new Intl.Collator('en', {
  numeric: true,
  sensitivity: 'base',
});

function owner(id: string) {
  return id.includes('/') ? (id.split('/')[0] ?? '') : '';
}

function family(name: string) {
  return name.replace(/\s*\(.*\)$/, '');
}

async function availableModels(workspaceId: number) {
  const available = await workspaceModels(workspaceId).getAvailable();

  return available.toSorted(
    (a, b) =>
      collator.compare(providerName(a.provider), providerName(b.provider)) ||
      collator.compare(owner(a.id), owner(b.id)) ||
      collator.compare(family(b.name), family(a.name)) ||
      collator.compare(a.name, b.name)
  );
}

type ModelKey = z.infer<typeof modelKeySchema>;

type Selection = z.infer<typeof modelSchema>;

export function sameModel(a: ModelKey, b: ModelKey) {
  return a.id === b.id && a.provider === b.provider;
}

export async function workspaceSettings(workspaceId: number) {
  const [saved] = await db
    .select()
    .from(schema.workspace)
    .where(eq(schema.workspace.id, workspaceId));

  return saved;
}

function allows(allowed: ModelKey[] | null | undefined, model: ModelKey) {
  return !allowed || allowed.some((key) => sameModel(key, model));
}

async function usableModels(workspaceId: number) {
  const [available, saved] = await Promise.all([
    availableModels(workspaceId),
    workspaceSettings(workspaceId),
  ]);

  const usable = available.filter((model) =>
    allows(saved?.allowedModels, model)
  );

  return { available, saved, usable };
}

type Usable = Awaited<ReturnType<typeof usableModels>>;

function price({ cost }: Model<Api>) {
  return cost.input + cost.output;
}

function usualModel({ saved, usable }: Usable) {
  const preferred = saved?.defaultModel;

  const chosen =
    preferred && usable.find((model) => sameModel(model, preferred));

  if (chosen) {
    return { model: chosen, thinkingLevel: preferred.thinkingLevel };
  }

  const own = usable.filter(
    ({ provider }) => preferred?.provider === LOCAL && provider === LOCAL
  );

  const pool = own.length > 0 ? own : usable;

  const [first] = saved?.allowedModels
    ? pool.toSorted((a, b) => price(a) - price(b))
    : pool;

  const model = pool.find(({ id }) => id === env.LAB_DEFAULT_MODEL) ?? first;

  return model && { model, thinkingLevel: undefined };
}

export async function defaultModel(workspaceId: number) {
  return usualModel(await usableModels(workspaceId));
}

export async function requireDefaultModel(workspaceId: number) {
  const found = await usableModels(workspaceId);

  const chosen = usualModel(found);

  if (!chosen) {
    throw new HTTPException(400, {
      message: found.saved?.allowedModels
        ? 'None of the allowed models are connected. Ask the admin to choose one.'
        : 'Add a provider in settings to start chatting',
    });
  }

  return chosen;
}

export async function saveWorkspace(
  workspaceId: number,
  values: Partial<typeof schema.workspace.$inferInsert>
) {
  await db
    .update(schema.workspace)
    .set(values)
    .where(eq(schema.workspace.id, workspaceId));
}

export async function setDefaultModel(
  workspaceId: number,
  { id, provider, thinkingLevel }: Selection
) {
  await findModel(workspaceId, { id, provider });

  await saveWorkspace(workspaceId, {
    defaultModel: { id, provider, thinkingLevel },
  });
}

export async function setAllowedModels(
  workspaceId: number,
  allowed: ModelKey[] | null
) {
  const chosen = await defaultModel(workspaceId);

  if (!chosen || allowed === null) {
    await saveWorkspace(workspaceId, { allowedModels: allowed });
    return;
  }

  const { id, provider } = chosen.model;

  if (!allows(allowed, { id, provider })) {
    throw new HTTPException(400, {
      message: 'The default model has to stay allowed',
    });
  }

  await saveWorkspace(workspaceId, {
    allowedModels: allowed,
    defaultModel: { id, provider, thinkingLevel: chosen.thinkingLevel },
  });
}

function described(model: Model<Api>) {
  return {
    contextWindow: model.contextWindow,
    id: model.id,
    maker: modelMaker(model),
    name: plainName(model.name),
    provider: model.provider,
    providerName: providerName(model.provider),
  };
}

export async function listModels(workspaceId: number) {
  if (
    workspaceId === FIRST_WORKSPACE &&
    Date.now() - refreshedAt > REFRESH_MS
  ) {
    void refreshLocal().catch(report);
  }

  const found = await usableModels(workspaceId);

  const usual = usualModel(found);

  return {
    default: usual
      ? {
          id: usual.model.id,
          provider: usual.model.provider,
          ...(usual.thinkingLevel && { thinkingLevel: usual.thinkingLevel }),
        }
      : null,
    limited: Boolean(found.saved?.allowedModels),
    models: found.usable.map((model) => ({
      ...described(model),
      defaultLevel: defaultLevel(model),
      thinkingLevels: getSupportedThinkingLevels(model),
    })),
  };
}

export async function modelChoices(workspaceId: number) {
  const { available, saved } = await usableModels(workspaceId);

  return {
    allowed: saved?.allowedModels ?? null,
    models: available.map((model) => ({
      ...described(model),
      price: { input: model.cost.input, output: model.cost.output },
    })),
  };
}

export async function connectedModel(
  workspaceId: number,
  { id, provider }: ModelKey
) {
  const connections = workspaceModels(workspaceId);

  return (await connections.checkAuth(provider))
    ? connections.getModel(provider, id)
    : undefined;
}

export async function usableModel(workspaceId: number, key: ModelKey) {
  const [model, saved] = await Promise.all([
    connectedModel(workspaceId, key),
    workspaceSettings(workspaceId),
  ]);

  return allows(saved?.allowedModels, key) ? model : undefined;
}

export async function findModel(workspaceId: number, key: ModelKey) {
  const model = await usableModel(workspaceId, key);

  if (!model) {
    throw new HTTPException(400, {
      message: 'This model isn’t available. Choose another one.',
    });
  }

  return model;
}

export function acceptsImages(model: Model<Api> | undefined) {
  return model?.input.includes('image') ?? false;
}

function startingLevel(model: Model<Api>) {
  return model.provider === LOCAL ? defaultLevel(model) : null;
}

export function modelChange(
  model: Model<Api>,
  thinkingLevel: ModelThinkingLevel | null = startingLevel(model)
) {
  return {
    model: { provider: model.provider, modelId: model.id },
    thinkingLevel: thinkingLevel && clampThinkingLevel(model, thinkingLevel),
  };
}

export async function chosenModel(
  workspaceId: number,
  selection: Selection | undefined
) {
  if (!selection) {
    return requireDefaultModel(workspaceId);
  }

  return {
    model: await findModel(workspaceId, selection),
    thinkingLevel: selection.thinkingLevel,
  };
}

export async function chosenChange(workspaceId: number, selection?: Selection) {
  const { model, thinkingLevel } = await chosenModel(workspaceId, selection);

  return modelChange(model, thinkingLevel);
}
