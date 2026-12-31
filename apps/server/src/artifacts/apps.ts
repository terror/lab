import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type {
  Conversation,
  ConversationId,
  EntryRecord,
} from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { AppDeletionEntry, AppEntry, deleteArtifact } from '@lab/harness';
import { readDetails } from '@lab/protocol/details';
import { writesApp } from '@lab/protocol/tools';
import { and, desc, eq, inArray, isNull, notExists, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import { type Reader, db } from '../core/db';
import { harness } from '../core/harness';
import {
  appKey,
  contains,
  keepsApps,
  notTrashed,
  ofApp,
  purged,
} from '../core/records';
import { storable } from '../core/text';
import { entryPages } from '../transcript/entries';
import { ancestors, clearNames } from '../transcript/lineage';
import { entryPipeline } from '../transcript/pipeline';

const table = schema.app;

function made(entry: EntryRecord) {
  if (AppDeletionEntry.is(entry)) {
    const { id, title } = entry.data;

    const at = new Date(entry.data.at);

    return {
      artifactId: id,
      deletedAt: at,
      title: storable(title),
      updatedAt: at,
    };
  }

  if (AppEntry.is(entry)) {
    const { at, id, title } = entry.data;

    return {
      artifactId: id,
      deletedAt: null,
      title: storable(title),
      updatedAt: new Date(at),
    };
  }

  const message = entry.model?.[0];

  if (message?.role !== 'toolResult' || !writesApp(message.toolName)) {
    return undefined;
  }

  const details = readDetails('artifact_update', message.details);

  return (
    details && {
      artifactId: details.id,
      deletedAt: null,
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
        .map((row) => [appKey(row), row])
    );

    return [...latest.values()];
  },
  store: (rows) =>
    db.transaction(async (tx) => {
      const saved = await tx
        .insert(table)
        .values(rows)
        .onConflictDoUpdate({
          set: {
            deletedAt: sql`excluded.deleted_at`,
            entryId: sql`excluded.entry_id`,
            title: sql`excluded.title`,
            updatedAt: sql`excluded.updated_at`,
          },
          setWhere: sql`excluded.entry_id > ${table.entryId}`,
          target: [table.conversationId, table.artifactId],
        })
        .returning({ entryId: table.entryId });

      await clearNames(
        tx,
        inArray(
          table.entryId,
          saved.map(({ entryId }) => entryId)
        )
      );
    }),
});

async function lastChange(id: ConversationId, artifactId: string) {
  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  if (!conversation) {
    return undefined;
  }

  for await (const items of entryPages(conversation, {}, 100)) {
    const [change] = items.flatMap((entry) => {
      const app = made(entry);

      return app?.artifactId === artifactId
        ? [{ ...app, entryId: entry.id, source: entry.conversationId }]
        : [];
    });

    if (change) {
      return change;
    }
  }

  return undefined;
}

export const kept = isNull(table.deletedAt);

type AppTable = {
  [Name in keyof typeof schema]: (typeof schema)[Name] extends {
    artifactId: unknown;
    conversationId: unknown;
  }
    ? Name
    : never;
}[keyof typeof schema];

export const appTables = Object.values({
  appHome: schema.appHome,
  appMember: schema.appMember,
  appSource: schema.appSource,
  artifactPin: schema.artifactPin,
  artifactState: schema.artifactState,
} satisfies {
  [Name in Exclude<AppTable, 'app'>]: (typeof schema)[Name];
});

export async function usedApps(reader: Reader, id: ConversationId) {
  const rows = await Promise.all(
    [table, schema.appHome, schema.appMember, schema.artifactPin].map((held) =>
      reader
        .select({ artifactId: held.artifactId })
        .from(held)
        .where(eq(held.conversationId, id))
    )
  );

  return new Set(rows.flat().map(({ artifactId }) => artifactId));
}

export async function deleteApp(
  conversation: Conversation,
  artifactId: string
) {
  const { id } = conversation;

  await conversation.commit(
    (tx) => deleteArtifact(tx, id, artifactId),
    BACKGROUND_CONTEXT
  );

  await db.transaction(async (tx) => {
    for (const held of appTables) {
      await tx
        .delete(held)
        .where(ofApp(held, { artifactId, conversationId: id }));
    }
  });
}

async function inheritedApps(ownerId: string) {
  const own = alias(table, 'own');

  const id = sql<ConversationId>`ancestor.id`;

  const rows = await db
    .select({
      artifactId: table.artifactId,
      changed: sql<boolean>`${table.entryId} > ancestor.cutoff`,
      conversationId: id,
      deletedAt: table.deletedAt,
      entryId: table.entryId,
      gone: sql<boolean>`${purged(table.conversationId)}`,
      source: table.conversationId,
      title: table.title,
      updatedAt: table.updatedAt,
    })
    .from(table)
    .innerJoin(
      ancestors(ownerId),
      eq(table.conversationId, sql`ancestor.source`)
    )
    .where(
      notExists(
        db
          .select({ id: own.artifactId })
          .from(own)
          .where(
            and(
              eq(own.conversationId, id),
              eq(own.artifactId, table.artifactId)
            )
          )
      )
    )
    .orderBy(id, sql`ancestor.cutoff desc`);

  const chains = Map.groupBy(rows, appKey);

  const apps = await Promise.all(
    [...chains.values()].map(async (chain) => {
      const gone = new Set(
        chain.flatMap((row) => (row.gone ? [row.source] : []))
      );

      const [nearest] = chain;

      if (!nearest || gone.size === 0) {
        return [];
      }

      const { artifactId, conversationId } = nearest;

      const shown = nearest.changed
        ? await lastChange(conversationId, artifactId)
        : nearest;

      return shown && !shown.deletedAt && gone.has(shown.source)
        ? [
            {
              artifactId,
              chat: true,
              conversationId,
              entryId: shown.entryId,
              title: shown.title,
              updatedAt: shown.updatedAt,
            },
          ]
        : [];
    })
  );

  return [...new Map(apps.flat().map((app) => [app.entryId, app])).values()];
}

export async function listApps(
  ownerId: string,
  terms: readonly string[],
  limit?: number
) {
  await appPipeline.flush();

  const query = db
    .select({
      artifactId: table.artifactId,
      chat: sql<boolean>`${notTrashed}`,
      conversationId: table.conversationId,
      entryId: table.entryId,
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
        kept,
        keepsApps,
        ...terms.map((term) => contains(table.title, term))
      )
    )
    .orderBy(desc(table.updatedAt), desc(table.entryId));

  const [rows, inherited] = await Promise.all([
    limit === undefined ? query : query.limit(limit),
    inheritedApps(ownerId),
  ]);

  const matching = inherited.filter(({ title }) =>
    terms.every((term) =>
      title.toLowerCase().includes(storable(term).toLowerCase())
    )
  );

  return [...rows, ...matching]
    .toSorted(
      (a, b) =>
        b.updatedAt.getTime() - a.updatedAt.getTime() || b.entryId - a.entryId
    )
    .slice(0, limit)
    .map(({ artifactId, chat, conversationId, title, updatedAt }) => ({
      artifactId,
      chat,
      conversationId,
      title,
      updatedAt: updatedAt.toISOString(),
    }));
}
