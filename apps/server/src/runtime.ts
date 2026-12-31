import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Harness } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { openHarness, purgeConversations } from '@lab/harness';
import * as Sentry from '@sentry/bun';
import { inArray } from 'drizzle-orm';

import { db } from './core/db';
import { harness, installHarness } from './core/harness';
import { toConversationId } from './core/ids';
import { registry } from './core/registry';
import { report } from './core/report';
import { env } from './env';
import { extensions } from './extensions';
import { endStreams } from './http/live-stream';
import { models, modelsFor } from './models/models';
import { flushAll } from './pipelines';
import { hiddenTools, readServiceKeys } from './services';

const FLUSH_MS = 2_000;

const REQUESTS_MS = 3_000;

const JOBS_MS = 2_000;

const CLOSE_MS = 5_000;

const ANSWER_SECONDS = 255;

export async function purgeDeleted(path: string) {
  const deleted = await db
    .select({ id: schema.conversationDeletion.id })
    .from(schema.conversationDeletion);

  const purged = purgeConversations(
    path,
    deleted.map(({ id }) => id)
  ).map(toConversationId);

  if (purged.length > 0) {
    await db
      .delete(schema.conversationDeletion)
      .where(inArray(schema.conversationDeletion.id, purged));
  }

  return purged;
}

export async function openLabHarness() {
  await readServiceKeys();

  await purgeDeleted(env.LAB_STORAGE_PATH);

  const opened = await openHarness({
    catalog: models,
    extensions,
    hiddenTools,
    modelsFor,
    onReport: ({ error, kind }) =>
      report(error, `Chat engine: ${kind}`, { kind }),
    path: env.LAB_STORAGE_PATH,
    registry,
  });

  installHarness(opened);
}

export async function exitOnFailure(
  closed: Harness['closed'],
  exit: (code: number) => void
) {
  const end = await closed;

  if (end.kind === 'failed') {
    await Sentry.flush(FLUSH_MS);

    exit(1);
  }
}

export function listen(
  hostname: string,
  fetch: (
    request: Request,
    server: Bun.Server<undefined>
  ) => Promise<Response> | Response
) {
  return Bun.serve({ fetch, hostname, idleTimeout: ANSWER_SECONDS });
}

function atMost(ms: number, work: Promise<unknown>) {
  return Promise.race([work, Bun.sleep(ms)]);
}

type Listener = { stop: (force?: boolean) => Promise<void> };

async function finishRequests(server: Listener) {
  const finished = server.stop();

  endStreams();

  await atMost(REQUESTS_MS, finished);

  void server.stop(true);
}

export async function shutDown(
  server: Listener,
  jobs: readonly (() => Promise<void>)[]
) {
  await finishRequests(server);
  await atMost(JOBS_MS, Promise.all(jobs.map((stop) => stop())));
  await atMost(CLOSE_MS, closeLabHarness());
}

export async function closeLabHarness() {
  await flushAll().catch(report);
  await harness().close(BACKGROUND_CONTEXT).catch(report);
  await flushAll().catch(report);
  await db.$client.close();
}
