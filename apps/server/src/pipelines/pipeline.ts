import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type {
  CommitChange,
  ConversationId,
  Cursor,
  EntryId,
  EntryRecord,
} from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import * as Sentry from '@sentry/bun';
import { SQL } from 'bun';
import { DrizzleQueryError, and, eq } from 'drizzle-orm';

import { db } from '../core/db';
import { harness } from '../core/harness';
import { owners, serial } from '../core/records';

export function observe<T>(
  select: (changes: readonly CommitChange[]) => readonly T[],
  handle: (items: readonly T[]) => Promise<void>,
  queue = serial()
) {
  return {
    flush: queue.flush,
    start: () => {
      harness().observeCommits({
        advance: ({ changes }) => {
          const items = select(changes);

          if (items.length > 0) {
            queue.run(() => handle(items));
          }
        },
        end: () => undefined,
      });
    },
  };
}

export function entryChanges(
  changes: readonly CommitChange[],
  keep: (entry: EntryRecord) => boolean
) {
  return changes.flatMap((change) =>
    change.type === 'entry' && keep(change.value) ? [change.value] : []
  );
}

export async function eachEntry(
  id: ConversationId,
  visit: (entries: readonly EntryRecord[]) => Promise<void>,
  after?: EntryId,
  cursor?: Cursor
): Promise<void> {
  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  const page = await conversation?.entries(
    {
      minEntryId:
        after === undefined ? undefined : ((after + 1) as EntryRecord['id']),
      order: 'ascending',
    },
    100,
    cursor,
    BACKGROUND_CONTEXT
  );

  if (!page) {
    return;
  }

  await visit(page.items);

  if (page.next !== undefined) {
    await eachEntry(id, visit, after, page.next);
  }
}

async function subagentsOf(
  id: ConversationId,
  cursor?: Cursor
): Promise<ConversationId[]> {
  const page = await harness().commit(
    (tx) => tx.scanConversations({ ownerConversationId: id }, 100, cursor),
    BACKGROUND_CONTEXT
  );

  const owned = page.items.map((record) => record.id);

  const nested = await Promise.all(owned.map((child) => subagentsOf(child)));

  const rest = page.next === undefined ? [] : await subagentsOf(id, page.next);

  return [...owned, ...nested.flat(), ...rest];
}

export async function backfill(
  pipeline: string,
  id: ConversationId,
  visit: (entries: readonly EntryRecord[]) => Promise<void>,
  conversation = id
) {
  const table = schema.backfillCheckpoint;

  const [checkpoint] = await db
    .select({ entryId: table.entryId })
    .from(table)
    .where(and(eq(table.pipeline, pipeline), eq(table.conversationId, id)));

  await eachEntry(
    conversation,
    async (entries) => {
      await visit(entries);

      const last = entries.at(-1);

      if (last) {
        await db
          .insert(table)
          .values({ conversationId: id, entryId: last.id, pipeline })
          .onConflictDoUpdate({
            set: { entryId: last.id },
            target: [table.pipeline, table.conversationId],
          });
      }
    },
    checkpoint?.entryId
  );
}

type Keyed = { conversationId: ConversationId; entryId: EntryId };

const rejections = ['22', '54'];

function rejected(error: unknown) {
  const cause = error instanceof DrizzleQueryError ? error.cause : error;

  return (
    cause instanceof SQL.PostgresError &&
    rejections.some((prefix) => cause.errno?.startsWith(prefix))
  );
}

function skip(pipeline: string, row: Keyed, error: unknown) {
  console.error(
    `Skipped entry ${row.entryId} of conversation ${row.conversationId} in the ${pipeline} backfill`,
    error
  );

  Sentry.captureException(error, { extra: { ...row, pipeline } });
}

function defer(
  pipeline: string,
  conversationId: ConversationId,
  error: unknown
) {
  console.error(
    `Stopped the ${pipeline} backfill of conversation ${conversationId}`,
    error
  );

  Sentry.captureException(error, { extra: { conversationId, pipeline } });
}

export function entryPipeline<Row extends Keyed>({
  keep,
  name,
  rows,
  store,
  subagents = false,
}: {
  keep: (entry: EntryRecord) => boolean;
  name: string;
  rows: (
    entries: readonly EntryRecord[],
    owned: ReadonlyMap<ConversationId, string>
  ) => Row[] | Promise<Row[]>;
  store: (rows: Row[]) => Promise<unknown>;
  subagents?: boolean;
}) {
  const build = async (entries: readonly EntryRecord[]) => {
    const owned = await owners(
      entries.map(({ conversationId }) => conversationId)
    );

    return rows(entries, owned);
  };

  const record = async (entries: readonly EntryRecord[]) => {
    const built = await build(entries);

    if (built.length > 0) {
      await store(built);
    }
  };

  const visit = async (page: readonly EntryRecord[]) => {
    const built = await build(page.filter(keep));

    if (built.length === 0) {
      return;
    }

    try {
      await store(built);

      return;
    } catch (error) {
      if (!rejected(error)) {
        throw error;
      }
    }

    for (const row of built) {
      try {
        await store([row]);
      } catch (error) {
        if (!rejected(error)) {
          throw error;
        }

        skip(name, row, error);
      }
    }
  };

  const catchUp = async (id: ConversationId) => {
    await backfill(name, id, visit);

    if (subagents) {
      for (const subagent of await subagentsOf(id)) {
        await backfill(`${name}/${subagent}`, id, visit, subagent);
      }
    }
  };

  return {
    backfill: async () => {
      const conversations = await db
        .select({ id: schema.conversation.id })
        .from(schema.conversation);

      for (const { id } of conversations) {
        await catchUp(id).catch((error: unknown) => defer(name, id, error));
      }
    },
    ...observe((changes) => entryChanges(changes, keep), record),
  };
}
