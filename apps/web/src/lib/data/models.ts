import { usePersistentState } from '@/lib/storage';
import { leavesServer } from '@lab/protocol/local';
import { modelSchema, type thinkingLevelSchema } from '@lab/protocol/schemas';
import { queryOptions, useQuery } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { z } from 'zod';

import { call, client } from './client';
import { useRefreshMutation } from './mutations';

export const modelsQueryOptions = queryOptions({
  queryKey: ['models'],
  queryFn: ({ signal }) =>
    call(client.models.$get(undefined, { init: { signal } })),
  refetchOnWindowFocus: 'always',
  staleTime: Infinity,
});

type Catalog = InferResponseType<typeof client.models.$get, 200>;

export type Model = Catalog['models'][number];

export type ThinkingLevel = z.infer<typeof thinkingLevelSchema>;

export type ModelChoice = z.infer<typeof modelSchema>;

const preferredModelSchema = modelSchema.optional();

export function usePreferredModel() {
  return usePersistentState('model', preferredModelSchema, undefined);
}

export async function setConversationModel(id: number, model: ModelChoice) {
  await call(
    client.conversations[':id'].model.$put({
      param: { id: String(id) },
      json: model,
    })
  );
}

export function useSetDefaultModel() {
  return useRefreshMutation(
    (json: ModelChoice) =>
      call(client.workspace['default-model'].$put({ json })),
    { invalidate: [modelsQueryOptions.queryKey] }
  );
}

const modelKeysSchema = z.array(
  z.object({ id: z.string(), provider: z.string() })
);

export type ModelKey = z.infer<typeof modelKeysSchema>[number];

export function sameModel(a: ModelKey, b: ModelKey | undefined) {
  return a.id === b?.id && a.provider === b.provider;
}

const recentModelsSchema = z.array(modelSchema);

const noModels: ModelKey[] = [];

const noChoices: ModelChoice[] = [];

export function useRecentModels() {
  return usePersistentState('recent-models', recentModelsSchema, noChoices);
}

export function useFavoriteModels() {
  return usePersistentState('favorite-models', modelKeysSchema, noModels);
}

function preferredOrDefault(
  catalog: Catalog | undefined,
  preferred: ModelChoice | undefined
) {
  const available = catalog?.models.some((model) =>
    sameModel(model, preferred)
  );

  if (available) {
    return preferred;
  }

  return catalog?.default ?? undefined;
}

export type AnsweringModel =
  | { kind: 'chosen'; model: ModelChoice | undefined }
  | { kind: 'lost'; model: undefined }
  | { kind: 'replaced'; model: ModelChoice; replacement: Model };

export function useAnsweringModel(
  model: ModelChoice | undefined
): AnsweringModel {
  const { data } = useQuery(modelsQueryOptions);

  const options = data?.models ?? [];

  const gone = model && !options.some((option) => sameModel(option, model));

  const standard = data?.default;

  if (!gone || !standard) {
    return { kind: 'chosen', model };
  }

  if (leavesServer(model.provider, standard.provider)) {
    return { kind: 'lost', model: undefined };
  }

  const replacement = options.find((option) => sameModel(option, standard));

  return replacement
    ? { kind: 'replaced', model: standard, replacement }
    : { kind: 'chosen', model: standard };
}

export function useModelName(model: ModelChoice | undefined) {
  const { data } = useQuery(modelsQueryOptions);

  const options = data?.models ?? [];

  return options.find((option) => sameModel(option, model))?.name;
}

export function useChatModel() {
  const models = useQuery(modelsQueryOptions);

  const [model, setModel] = usePreferredModel();

  return [preferredOrDefault(models.data, model), setModel] as const;
}
