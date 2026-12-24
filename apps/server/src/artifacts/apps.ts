import type { EntryRecord } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { AppEntry, readDetails } from '@lab/harness';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';

import { db } from '../core/db';
import { contains } from '../core/records';
import { storable } from '../core/text';
import { entryPipeline } from '../pipelines/pipeline';

const table = schema.app;

const makingTools = new Set(['artifact_create', 'artifact_update']);

function made(entry: EntryRecord) {
  if (AppEntry.is(entry)) {
    const { at, id, title } = entry.data;

    return {
      artifactId: id,
      title: storable(title),
      updatedAt: new Date(at),
    };
  }

  const message = entry.model?.[0];

  if (
    message?.role !== 'toolResult' ||
    message.isError ||
    !makingTools.has(message.toolName)
  ) {
    return undefined;
  }

  const details = readDetails('artifact_update', message.details);

  return (
    details && {
      artifactId: details.id,
      title: storable(details.title),
      updatedAt: new Date(message.timestamp),
    }
  );
}

export const appPipeline = entryPipeline({
  keep: (entry) => made(entry) !== undefined,
  name: 'apps',
  rows: (entries, owned) => {
    const rows = entries.flatMap((entry) => {
      const app = made(entry);
      const ownerId = owned.get(entry.conversationId);

      return app && ownerId
        ? [
            {
              ...app,
              conversationId: entry.conversationId,
              entryId: entry.id,
              ownerId,
            },
          ]
        : [];
    });

    const latest = new Map(
      rows
        .toSorted((a, b) => a.entryId - b.entryId)
        .map((row) => [`${row.conversationId}/${row.artifactId}`, row])
    );

    return [...latest.values()];
  },
  store: (rows) =>
    db
      .insert(table)
      .values(rows)
      .onConflictDoUpdate({
        set: {
          entryId: sql`excluded.entry_id`,
          title: sql`excluded.title`,
          updatedAt: sql`excluded.updated_at`,
        },
        setWhere: sql`excluded.entry_id > ${table.entryId}`,
        target: [table.conversationId, table.artifactId],
      }),
});

export async function listApps(
  ownerId: string,
  terms: readonly string[],
  limit?: number
) {
  await appPipeline.flush();

  const query = db
    .select({
      artifactId: table.artifactId,
      conversationId: table.conversationId,
      title: table.title,
      updatedAt: table.updatedAt,
    })
    .from(table)
    .innerJoin(
      schema.conversation,
      eq(schema.conversation.id, table.conversationId)
    )
    .where(
      and(
        eq(table.ownerId, ownerId),
        isNull(schema.conversation.deletedAt),
        ...terms.map((term) => contains(table.title, term))
      )
    )
    .orderBy(desc(table.updatedAt), desc(table.entryId));

  const rows = await (limit === undefined ? query : query.limit(limit));

  return rows.map((row) => ({
    ...row,
    updatedAt: row.updatedAt.toISOString(),
  }));
}
