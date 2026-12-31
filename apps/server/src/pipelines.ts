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

const pipelines: readonly Pipeline[] = [
  projectionPipeline,
  usagePipeline,
  { flush: flushHelperUsage },
  libraryPipeline,
  appPipeline,
  historyPipeline,
  toolUsePipeline,
];

export function backfillAll() {
  for (const { backfill } of pipelines) {
    void backfill?.().catch(report);
  }
}

export async function flushAll() {
  await Promise.all(pipelines.map(({ flush }) => flush()));
}

export function startPipelines() {
  for (const { start } of pipelines) {
    start?.();
  }
}
