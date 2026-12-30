import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { and, eq } from 'drizzle-orm';

import { db } from '../core/db';
import { liveChatsOf } from '../core/records';
import { lineage, within } from '../transcript/lineage';

const table = schema.conversation;

export async function chatSides(ownerId: string, id: ConversationId) {
  const segments = await lineage(id);

  const start = segments.findIndex(({ relation }) => relation.kind === 'side');

  const own = start === -1 ? segments : segments.slice(0, start + 1);

  const rows = await db
    .select({ after: table.parentEntryId, id: table.id, title: table.title })
    .from(table)
    .where(
      and(
        liveChatsOf(ownerId),
        eq(table.branch, 'side'),
        within(own, {
          conversationId: table.parentId,
          entryId: table.parentEntryId,
        })
      )
    )
    .orderBy(table.parentEntryId, table.id);

  return rows.flatMap(({ after, ...side }) =>
    after === null ? [] : [{ ...side, after }]
  );
}
