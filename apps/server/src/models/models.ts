import type { Api, Model, ModelThinkingLevel } from '@earendil-works/pi-ai';
import {
  clampThinkingLevel,
  getSupportedThinkingLevels,
} from '@earendil-works/pi-ai/models';
import { builtinModels } from '@earendil-works/pi-ai/providers/all';
import { schema } from '@lab/db';
import { LOCAL } from '@lab/protocol/local';
import type { modelKeySchema, modelSchema } from '@lab/protocol/schemas';
import { eq } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import type { z } from 'zod';

import { credentials } from '../core/credentials';
import { db } from '../core/db';
import { report } from '../core/report';
import { FIRST_WORKSPACE } from '../core/workspaces';
import { env } from '../env';
import { localProvider, savedModels } from './local';
import { modelMaker, plainName } from './maker';

export const models = builtinModels({
  authContext: {
    env: async () => undefined,
    fileExists: async () => false,
  },
  credentials,
  modelsStore: savedModels,
});

const REFRESH_MS = 30_000;

let refreshedAt = 0;

export async function refreshLocal() {
  refreshedAt = Date.now();

  await models.refresh({ force: true, providers: [LOCAL] });
}

models.setProvider(localProvider(refreshLocal));

export async function restoreLocal() {
  await models.refresh({ allowNetwork: false, providers: [LOCAL] });
}

function withStrictChoice(model: Model<Api>): Model<Api> {
  return model.api === 'openai-responses' && model.id.startsWith('gpt-')
    ? { ...model, compat: { ...model.compat, supportsStrictMode: true } }
    : model;
}

for (const id of ['opencode', 'opencode-go']) {
  const provider = models.getProvider(id);

  if (provider) {
    models.setProvider({
      ...provider,
      getModels: () => provider.getModels().map(withStrictChoice),
    });
  }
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

const unreliableUnlessThinking = /gemma-?4/i;

function answersWithoutThinking(model: Model<Api>) {
  return (
    getSupportedThinkingLevels(model).includes('off') &&
    !(model.provider === LOCAL && unreliableUnlessThinking.test(model.id))
  );
}

export function defaultLevel(model: Model<Api>) {
  const level = answersWithoutThinking(model)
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

async function availableModels() {
  const available = await models.getAvailable();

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

export async function workspaceSettings() {
  const [saved] = await db
    .select()
    .from(schema.workspace)
    .where(eq(schema.workspace.id, FIRST_WORKSPACE));

  return saved;
}

function allows(allowed: ModelKey[] | null | undefined, model: ModelKey) {
  return !allowed || allowed.some((key) => sameModel(key, model));
}

async function usableModels() {
  const [available, saved] = await Promise.all([
    availableModels(),
    workspaceSettings(),
  ]);

  const usable = available.filter((model) =>
    allows(saved?.allowedModels, model)
  );

  return { saved, usable };
}

function price({ cost }: Model<Api>) {
  return cost.input + cost.output;
}

export async function defaultModel() {
  const { saved, usable } = await usableModels();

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

export async function requireDefaultModel() {
  const chosen = await defaultModel();

  if (!chosen) {
    const saved = await workspaceSettings();

    throw new HTTPException(400, {
      message: saved?.allowedModels
        ? 'None of the allowed models are connected. Ask the admin to choose one.'
        : 'Add a provider in settings to start chatting',
    });
  }

  return chosen;
}

export async function saveWorkspace(
  values: Partial<typeof schema.workspace.$inferInsert>
) {
  await db
    .update(schema.workspace)
    .set(values)
    .where(eq(schema.workspace.id, FIRST_WORKSPACE));
}

export async function setDefaultModel({
  id,
  provider,
  thinkingLevel,
}: Selection) {
  await findModel({ id, provider });

  await saveWorkspace({ defaultModel: { id, provider, thinkingLevel } });
}

export async function setAllowedModels(allowed: ModelKey[] | null) {
  const chosen = await defaultModel();

  if (!chosen || allowed === null) {
    await saveWorkspace({ allowedModels: allowed });
    return;
  }

  const { id, provider } = chosen.model;

  if (!allows(allowed, { id, provider })) {
    throw new HTTPException(400, {
      message: 'The default model has to stay allowed',
    });
  }

  await saveWorkspace({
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

export async function listModels() {
  if (Date.now() - refreshedAt > REFRESH_MS) {
    void refreshLocal().catch(report);
  }

  const { saved, usable } = await usableModels();

  return {
    limited: Boolean(saved?.allowedModels),
    models: usable.map((model) => ({
      ...described(model),
      defaultLevel: defaultLevel(model),
      thinkingLevels: getSupportedThinkingLevels(model),
    })),
  };
}

export async function modelChoices() {
  const [available, saved] = await Promise.all([
    availableModels(),
    workspaceSettings(),
  ]);

  return {
    allowed: saved?.allowedModels ?? null,
    models: available.map((model) => ({
      ...described(model),
      price: { input: model.cost.input, output: model.cost.output },
    })),
  };
}

export async function usableModel({ id, provider }: ModelKey) {
  const model = models.getModel(provider, id);

  const [connected, saved] = await Promise.all([
    models.checkAuth(provider),
    workspaceSettings(),
  ]);

  return model && connected && allows(saved?.allowedModels, { id, provider })
    ? model
    : undefined;
}

export async function findModel(key: ModelKey) {
  const model = await usableModel(key);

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

export async function chosenModel(selection: Selection | undefined) {
  if (!selection) {
    return requireDefaultModel();
  }

  return {
    model: await findModel(selection),
    thinkingLevel: selection.thinkingLevel,
  };
}

export async function chosenChange(selection?: Selection) {
  const { model, thinkingLevel } = await chosenModel(selection);

  return modelChange(model, thinkingLevel);
}
