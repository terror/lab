import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type {
  Api,
  Context,
  Message,
  Model,
  Models,
  SimpleStreamOptions,
} from '@earendil-works/pi-ai';
import { lazyStream } from '@earendil-works/pi-ai/api/lazy';
import {
  CompactionTask,
  type ConversationId,
  GenerationTask,
  type Harness,
  ProviderDoc,
  hook,
} from '@earendil-works/pi-durable';

export type ModelsFor = (conversationId: ConversationId) => Promise<Models>;

const NO_CHAT = 'Lab couldn’t tell which chat this request is for.';

function refuse(): never {
  throw new Error(NO_CHAT);
}

export function routing(
  catalog: Models,
  modelsFor: ModelsFor,
  opened: () => Promise<Harness>
) {
  const askers = new WeakMap<Message, ConversationId>();

  const hooks = [
    hook(GenerationTask, {
      beforeRequest: ({ messages }, api) => {
        const last = messages.at(-1);

        if (!last) {
          return undefined;
        }

        const tagged = { ...last };

        askers.set(tagged, api.conversationId);

        return { messages: [...messages.slice(0, -1), tagged] };
      },
    }),
  ];

  const taggedChat = async ({ messages }: Context) => {
    const last = messages.at(-1);

    return last && askers.get(last);
  };

  const compactingChat = async (sessionId: string | undefined) => {
    const harness = await opened();

    const { tasks } = await harness.inspect(BACKGROUND_CONTEXT);

    for (const { record } of tasks) {
      if (record.kind === CompactionTask.definition.name) {
        const provider = await harness.snapshot(
          ProviderDoc,
          record.conversationId,
          BACKGROUND_CONTEXT
        );

        if (provider && provider.sessionId === sessionId) {
          return record.conversationId;
        }
      }
    }

    return undefined;
  };

  const request = (
    model: Model<Api>,
    context: Context,
    options: SimpleStreamOptions | undefined,
    chat: Promise<ConversationId | undefined>
  ) =>
    lazyStream(
      model,
      async () => {
        const models = await modelsFor((await chat) ?? refuse());

        const own = models.getModel(model.provider, model.id);

        if (!own) {
          throw new Error(`${model.provider}/${model.id} isn’t available.`);
        }

        return models.streamSimple(own, context, options);
      },
      undefined,
      options?.signal
    );

  const models: Models = {
    cancelDeferred: refuse,
    checkAuth: refuse,
    classify: refuse,
    complete: refuse,
    completeSimple: (model, context, options) =>
      request(
        model,
        context,
        options,
        compactingChat(options?.sessionId)
      ).result(),
    fetchDeferred: refuse,
    generateImages: refuse,
    getAllAvailable: refuse,
    getAllModels: (provider) => catalog.getAllModels(provider),
    getAuth: refuse,
    getAvailable: refuse,
    getAvailableOfType: refuse,
    getModel: (provider, id) => catalog.getModel(provider, id),
    getModelOfType: (type, provider, id) =>
      catalog.getModelOfType(type, provider, id),
    getModels: (provider) => catalog.getModels(provider),
    getModelsOfType: (type, provider) =>
      catalog.getModelsOfType(type, provider),
    getProvider: (id) => catalog.getProvider(id),
    getProviders: () => catalog.getProviders(),
    login: refuse,
    logout: refuse,
    refresh: refuse,
    stream: refuse,
    streamDeferred: refuse,
    streamSimple: (model, context, options) =>
      request(model, context, options, taggedChat(context)),
  };

  return { hooks, models };
}
