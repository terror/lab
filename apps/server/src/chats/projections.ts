import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type {
  CommitChange,
  Conversation,
  ConversationId,
  EntryRecord,
} from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { TitleDoc } from '@lab/harness';
import { and, eq, not, or, sql } from 'drizzle-orm';

import { db, lockChat } from '../core/db';
import { harness } from '../core/harness';
import { purged, sharedSince } from '../core/records';
import { report } from '../core/report';
import { storable } from '../core/text';
import { inOrder } from '../core/turns';
import { entryPages } from '../transcript/entries';
import { isMessage, messageSchedule } from '../transcript/message-entry';
import { observe } from '../transcript/pipeline';
import { settleRuns, settlesRun, unreported } from '../transcript/runs';

type Columns = Partial<
  Omit<typeof schema.conversation.$inferInsert, 'id' | 'ownerId'>
>;

async function titleOf(id: ConversationId): Promise<Columns> {
  const doc = await harness().snapshot(TitleDoc, id, BACKGROUND_CONTEXT);

  if (!doc) {
    return {};
  }

  return { title: doc.title === null ? null : storable(doc.title) };
}

async function latestReported(
  conversation: Conversation
): Promise<EntryRecord | undefined> {
  for await (const items of entryPages(conversation)) {
    const messages = items
      .filter(isMessage)
      .map((entry) => ({ entry, run: messageSchedule(entry)?.run }));

    const silent = await unreported(messages.flatMap(({ run }) => run ?? []));

    const reported = messages.find(
      ({ run }) => run === undefined || !silent.has(run)
    );

    if (reported) {
      return reported.entry;
    }
  }

  return undefined;
}

async function lastMessageOf(id: ConversationId): Promise<Columns> {
  await settleRuns(id);

  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  const entry = conversation && (await latestReported(conversation));

  const timestamp =
    entry?.conversationId === id ? entry.model?.[0]?.timestamp : undefined;

  if (timestamp === undefined) {
    return {};
  }

  const sharedAt = (await sharedSince(id))?.getTime() ?? 0;

  return { lastMessageAt: new Date(Math.max(timestamp, sharedAt)) };
}

function changedChat(change: CommitChange) {
  if (change.type === 'document') {
    return change.record.kind === TitleDoc.definition.kind
      ? change.conversationId
      : undefined;
  }

  const news =
    (change.type === 'entry' && isMessage(change.value)) ||
    (change.type === 'submission' && settlesRun(change.value));

  return news ? change.value.conversationId : undefined;
}

function differs(values: Columns) {
  const table = schema.conversation;

  return or(
    ...Object.entries(values).map(([name, value]) => {
      const column = table[name as keyof Columns];

      return sql`${column} is distinct from ${sql.param(value, column)}`;
    })
  );
}

export function project(id: ConversationId) {
  return inOrder(`project ${id}`, async () => {
    const [title, lastMessage] = await Promise.all([
      titleOf(id),
      lastMessageOf(id),
    ]);

    const values = { ...title, ...lastMessage };

    if (Object.keys(values).length === 0) {
      return;
    }

    await db.transaction(async (tx) => {
      await lockChat(tx, id);

      await tx
        .update(schema.conversation)
        .set(values)
        .where(
          and(
            eq(schema.conversation.id, id),
            not(purged(schema.conversation.id)),
            differs(values)
          )
        );
    });
  });
}

export const projectionPipeline = {
  backfill: projectAll,
  ...observe(
    (changes) => [
      ...new Set(changes.flatMap((change) => changedChat(change) ?? [])),
    ],
    project
  ),
};

export const flushProjections = projectionPipeline.flush;

export async function projectAll() {
  const rows = await db
    .select({ id: schema.conversation.id })
    .from(schema.conversation);

  for (const { id } of rows) {
    await project(id).catch(report);
  }
}
