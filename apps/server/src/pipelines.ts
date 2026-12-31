import { appPipeline } from './artifacts/apps';
import { toolUsePipeline } from './capabilities/tool-use';
import { projectionPipeline } from './chats/projections';
import { report } from './core/report';
import { historyPipeline } from './history/pipeline';
import { libraryPipeline } from './library/items';
import { usagePipeline } from './usage/events';
import { flushHelperUsage } from './usage/helpers';

type Pipeline = {
  backfill?: () => Promise<unknown>;
  flush: () => Promise<void>;
  start?: () => void;
};

export const pipelines: Readonly<Record<string, Pipeline>> = {
  chats: projectionPipeline,
  usage: usagePipeline,
  helpers: { flush: flushHelperUsage },
  library: libraryPipeline,
  apps: appPipeline,
  history: historyPipeline,
  tools: toolUsePipeline,
};

export function backfillAll() {
  for (const { backfill } of Object.values(pipelines)) {
    void backfill?.().catch(report);
  }
}

export async function flushAll() {
  await Promise.all(Object.values(pipelines).map(({ flush }) => flush()));
}

export function startPipelines() {
  for (const { start } of Object.values(pipelines)) {
    start?.();
  }
}
