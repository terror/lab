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
export { descriptions, mcpDescriptions, templates } from './prompts';
export { purgeConversations } from './purge';
export type { HiddenTools } from './offering';
export { createRegistry } from '@earendil-works/pi-durable';

const MAX_RETRIES = 6;

export type HarnessOptions = {
  extensions: readonly Extension[];
  hiddenTools: HiddenTools;
  models: Models;
  onReport?: (report: Report) => void;
  path: string;
  registry?: Registry;
};

export async function openHarness({
  extensions,
  hiddenTools,
  models,
  onReport,
  path,
  registry = createRegistry(),
}: HarnessOptions): Promise<Harness> {
  const errors = toolErrors(registry);

  const offered = offering(hiddenTools);

  const builtins = [
    ...extensions,
    {
      ...errors,
      hooks: [...(errors.hooks ?? []), ...offered.hooks],
      wraps: offered.wraps,
    },
  ].map((extension) => installExtension(registry, extension));

  const storage = await openNodeSqliteStorage(path);

  try {
    return await Harness.open(
      storage,
      {
        models,
        onReport,
        registry,
        settings: {
          get compaction() {
            return { modelOverrides: smallModels(models) };
          },
          extensions: builtins,
          retry: { maxRetries: MAX_RETRIES },
        },
      },
      BACKGROUND_CONTEXT
    );
  } catch (error) {
    await storage.close(BACKGROUND_CONTEXT).catch(() => {});
    throw error;
  }
}
