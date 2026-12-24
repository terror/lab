import {
  BACKGROUND_CONTEXT,
  type Context,
} from '@earendil-works/chord/context';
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
import { ownLimits } from './extensions/output';

export * from './activity';
export * from './app-icons';
export { setTweaks } from './app-tweaks';
export * from './details';
export * from './extensions';
export {
  type HelperKind,
  type HelperUsage,
  completeHelper,
  helperModels,
} from './helper';
export { adoptGlobalDocs } from './adopt';
export { purgeConversations } from './purge';
export { createRegistry } from '@earendil-works/pi-durable';

const MAX_RETRIES = 6;

export type HarnessOptions = {
  extensions: readonly Extension[];
  models: Models;
  onReport?: (report: Report) => void;
  path: string;
  registry?: Registry;
};

export async function openHarness(
  {
    extensions,
    models,
    onReport,
    path,
    registry = createRegistry(),
  }: HarnessOptions,
  context: Context = BACKGROUND_CONTEXT
): Promise<Harness> {
  const builtins = [...extensions.map(ownLimits), toolErrors(registry)];

  for (const extension of builtins) {
    registry.install(extension);
  }

  const storage = await openNodeSqliteStorage(path);

  try {
    const harness = await Harness.open(
      storage,
      {
        models,
        onReport,
        registry,
        settings: { extensions: builtins, retry: { maxRetries: MAX_RETRIES } },
      },
      context
    );

    harness.resume();

    return harness;
  } catch (error) {
    await storage.close(BACKGROUND_CONTEXT).catch(() => {});
    throw error;
  }
}
