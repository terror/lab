import { schema } from '@lab/db';
import { TEMPORARY_HOURS } from '@lab/protocol/lengths';
import { and, desc, eq, isNotNull, not } from 'drizzle-orm';

import { dropExpired } from '../chats/temporary';
import { db } from '../core/db';
import { purged } from '../core/records';
import { report } from '../core/report';
import { every } from '../core/turns';
import { flushUsage } from '../usage/events';
import { purgeChat } from './chats';

const table = schema.conversation;

const HOUR_MS = 3_600_000;

const POLL_MS = 60_000;

export async function purgeTemporary(now = new Date()) {
  await dropExpired(new Date(now.getTime() - TEMPORARY_HOURS * HOUR_MS));

  const rows = await db
    .select({ id: table.id, ownerId: table.ownerId })
    .from(table)
    .where(
      and(
        eq(table.temporary, true),
        isNotNull(table.deletedAt),
        not(purged(table.id))
      )
    )
    .orderBy(desc(table.id));

  if (rows.length === 0) {
    return;
  }

  await flushUsage();

  for (const { id, ownerId } of rows) {
    await purgeChat(ownerId, id).catch(report);
  }
}

export function startPurging() {
  return every(POLL_MS, purgeTemporary, { immediately: true });
}
