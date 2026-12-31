import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Models } from '@earendil-works/pi-ai';
import {
  type Extension,
  Harness,
  type Registry,
  type Report,
  createRegistry,
} from '@earendil-works/pi-durable';
import { openNodeSqliteStorage } from '@earendil-works/pi-durable/storage/sqlite/node';

import { toolErrors } from './extensions/errors';
import { installExtension } from './extensions/output';
import { type HiddenTools, offering } from './offering';
import { type ModelsFor, routing } from './routing';
import { smallModels } from './window';

export * from './extensions';
export {
  type HelperKind,
  type HelperUsage,
  completeHelper,
  helperModels,
  helperOptions,
} from './helper';
export { pages } from './pages';
export { mcpDescriptions, templates } from './prompts';
export { purgeConversations } from './purge';
export type { HiddenTools } from './offering';
export type { ModelsFor } from './routing';
export { createRegistry } from '@earendil-works/pi-durable';

const MAX_RETRIES = 6;

export type HarnessOptions = {
  catalog: Models;
  extensions: readonly Extension[];
  hiddenTools: HiddenTools;
  modelsFor: ModelsFor;
  onReport?: (report: Report) => void;
  path: string;
  registry?: Registry;
};

export async function openHarness({
  catalog,
  extensions,
  hiddenTools,
  modelsFor,
  onReport,
  path,
  registry = createRegistry(),
}: HarnessOptions): Promise<Harness> {
  const { hooks, models } = routing(catalog, modelsFor, () => opened);

  const errors = toolErrors(registry);

  const offered = offering(hiddenTools);

  const builtins = [
    ...extensions,
    {
      ...errors,
      hooks: [...(errors.hooks ?? []), ...offered.hooks, ...hooks],
      wraps: offered.wraps,
    },
  ].map((extension) => installExtension(registry, extension));

  const storage = await openNodeSqliteStorage(path);

  const opened = Harness.open(
    storage,
    {
      models,
      onReport,
      registry,
      settings: {
        get compaction() {
          return { modelOverrides: smallModels(catalog) };
        },
        extensions: builtins,
        retry: { maxRetries: MAX_RETRIES },
      },
    },
    BACKGROUND_CONTEXT
  );

  try {
    return await opened;
  } catch (error) {
    await storage.close(BACKGROUND_CONTEXT).catch(() => {});
    throw error;
  }
}
