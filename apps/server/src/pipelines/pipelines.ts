import { appPipeline } from '../artifacts/apps';
import { historyPipeline } from '../chats/history';
import { report } from '../core/report';
import { libraryPipeline } from '../library/items';
import { flushHelperUsage } from '../usage/helpers';
import { usagePipeline } from '../usage/routes';
import { projectionPipeline } from './projections';
import { toolUsePipeline } from './tool-use';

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
