import type { AgentChange, ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { templates } from '@lab/harness';
import { and, eq, inArray, lte, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { db } from '../core/db';
import { abortChats } from '../core/harness';
import { ownChats } from '../core/records';
import { report } from '../core/report';
import { queryRows } from '../core/rows';
import { flushProjections } from './projections';

const table = schema.conversation;

export const temporaryAgent = {
  extensions: [
    'codemode',
    'lab.answer',
    'lab.ask',
    'lab.assistant',
    'lab.cards',
    'lab.compaction',
    'lab.docs',
    'lab.errors',
    'lab.images',
    'lab.output',
    'lab.places',
    'lab.plan',
    'lab.spend',
    'lab.web',
  ].map((name) => ({ name })),
  instructions: templates.temporary,
} satisfies AgentChange;

export function checkLasting(temporary: boolean) {
  if (temporary) {
    throw new HTTPException(409, {
      message: 'You can’t do this with a temporary chat',
    });
  }
}

async function versionsOf(id: ConversationId) {
  const rows = await queryRows<{ id: ConversationId }>(sql`
    with recursive version(id, parent_id) as (
      select id, parent_id from conversation where id = ${id}
      union
      select other.id, other.parent_id
      from conversation as other
      join version on other.parent_id in (version.id, version.parent_id)
        or other.id = version.parent_id
    )
    select id from version
  `);

  return rows.map((row) => row.id);
}

export async function dropTemporary(ownerId: string, id: ConversationId) {
  const dropped = await db
    .update(table)
    .set({ deletedAt: new Date() })
    .where(
      and(
        inArray(table.id, await versionsOf(id)),
        eq(table.temporary, true),
        ownChats(ownerId)
      )
    )
    .returning({ id: table.id });

  await abortChats(dropped.map((row) => row.id)).catch(report);
}

export async function dropExpired(before: Date) {
  await flushProjections();

  await db
    .update(table)
    .set({ deletedAt: new Date() })
    .where(
      and(
        eq(table.temporary, true),
        sql`${table.deletedAt} is null`,
        lte(table.lastMessageAt, before)
      )
    );
}
