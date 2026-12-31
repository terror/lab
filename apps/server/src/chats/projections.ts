import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type {
  CommitChange,
  Conversation,
  ConversationDocToken,
  ConversationId,
  EntryRecord,
  JsonObject,
} from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { TitleDoc } from '@lab/harness';
import { and, eq, not } from 'drizzle-orm';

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

type Projection = {
  read: (id: ConversationId) => Promise<Columns>;
  source: (change: CommitChange) => ConversationId | undefined;
};

function projection<T extends JsonObject>(
  doc: ConversationDocToken<T>,
  columns: (value: T) => Columns
): Projection {
  return {
    read: async (id) => {
      const value = await harness().snapshot(doc, id, BACKGROUND_CONTEXT);

      return value ? columns(value) : {};
    },
    source: (change) =>
      change.type === 'document' && change.record.kind === doc.definition.kind
        ? change.conversationId
        : undefined,
  };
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

const lastMessage: Projection = {
  read: async (id) => {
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
  },
  source: (change) => {
    const news =
      (change.type === 'entry' && isMessage(change.value)) ||
      (change.type === 'submission' && settlesRun(change.value));

    return news ? change.value.conversationId : undefined;
  },
};

const projections = [
  projection(TitleDoc, ({ title }) => ({
    title: title === null ? null : storable(title),
  })),
  lastMessage,
];

export function project(id: ConversationId) {
  return inOrder(`project ${id}`, async () => {
    const columns = await Promise.all(projections.map(({ read }) => read(id)));

    const values = columns.reduce((all, column) => ({ ...all, ...column }), {});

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
            not(purged(schema.conversation.id))
          )
        );
    });
  });
}

async function projectEach(ids: readonly ConversationId[]) {
  for (const id of ids) {
    await project(id).catch(report);
  }
}

export const projectionPipeline = {
  backfill: projectAll,
  ...observe(
    (changes) => [
      ...new Set(
        changes.flatMap((change) =>
          projections.flatMap(({ source }) => {
            const id = source(change);

            return id === undefined ? [] : [id];
          })
        )
      ),
    ],
    project
  ),
};

export const flushProjections = projectionPipeline.flush;

export async function projectAll() {
  const rows = await db
    .select({ id: schema.conversation.id })
    .from(schema.conversation);

  await projectEach(rows.map(({ id }) => id));
}
