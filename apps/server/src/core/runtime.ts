import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Harness } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { adoptGlobalDocs, openHarness, purgeConversations } from '@lab/harness';
import * as Sentry from '@sentry/bun';
import { inArray, sql } from 'drizzle-orm';

import { env } from '../env';
import { extensions } from '../extensions';
import { models } from '../models/models';
import { flushAll } from '../pipelines/pipelines';
import { db } from './db';
import { harness, installHarness } from './harness';
import { toConversationId } from './ids';
import { registry } from './registry';
import { report } from './report';

const FLUSH_MS = 2_000;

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
  await purgeDeleted(env.LAB_STORAGE_PATH);

  const opened = await openHarness({
    extensions,
    models,
    onReport: ({ error, kind }) =>
      report(error, `Chat engine: ${kind}`, { kind }),
    path: env.LAB_STORAGE_PATH,
    registry,
  });

  installHarness(opened);

  const [admin] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(sql`lower(${schema.user.email}) = lower(${env.LAB_ADMIN_EMAIL})`);

  if (admin) {
    await adoptGlobalDocs(opened, admin.id, BACKGROUND_CONTEXT);
  }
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

export async function closeLabHarness() {
  await harness().close(BACKGROUND_CONTEXT).catch(report);
  await flushAll().catch(report);
  await db.$client.close();
}
