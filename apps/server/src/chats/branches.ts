import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  type AgentChange,
  AgentDoc,
  type Conversation,
  type ConversationId,
  type EntryId,
  type EntryRecord,
} from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import {
  ArtifactsDoc,
  TitleDoc,
  rewindArtifacts,
  rewindPlan,
} from '@lab/harness';
import { and, eq, inArray, isNotNull, isNull, lte, or } from 'drizzle-orm';
import { z } from 'zod';

import { copyValues } from '../artifacts/state';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { toEntryId } from '../core/ids';
import { found } from '../http/found';
import { findModel, modelChange, models } from '../models/models';
import { modelSchema } from '../schemas';
import { checkSpend } from '../usage/spend';
import { startChat } from './actions';
import { type Parent, type Segment, lineage, parentOf } from './lineage';
import { checkAttachments, entryAttachments, submitMessage } from './messages';

const table = schema.conversation;

export type { Parent };

type Fork = { after: number | null; chats: number[] };

type Group = {
  after: EntryId | null;
  branches: ConversationId[];
  original: ConversationId;
};

async function newestEntry(
  conversation: Conversation,
  { maxEntryId, minEntryId }: { maxEntryId: EntryId; minEntryId?: EntryId }
) {
  const { items } = await conversation.entries(
    { maxEntryId, minEntryId },
    1,
    undefined,
    BACKGROUND_CONTEXT
  );

  return items[0];
}

export async function branchPoint(
  conversation: Conversation,
  entryId: EntryId,
  role: 'assistant' | 'user'
) {
  const target = await newestEntry(conversation, {
    maxEntryId: entryId,
    minEntryId: entryId,
  });

  const entry = found(
    target?.model?.[0]?.role === role && target,
    'Message not found'
  );

  const previous = await newestEntry(conversation, {
    maxEntryId: toEntryId(entryId - 1),
  });

  if (previous) {
    return {
      entry,
      parent: { conversationId: previous.conversationId, entryId: previous.id },
    };
  }

  const parent = await parentOf(entry.conversationId);

  return {
    entry,
    parent: {
      conversationId:
        parent?.entryId === null ? parent.conversationId : entry.conversationId,
      entryId: null,
    },
  };
}

function current(group: Group, segments: readonly Segment[]) {
  if (group.after === null) {
    return segments.at(-1)?.id;
  }

  const index = segments.findIndex(({ id }) => id === group.original);

  return segments[index]?.cutoff === group.after
    ? segments[index - 1]?.id
    : group.original;
}

async function liveChats(ownerId: string, ids: readonly ConversationId[]) {
  if (ids.length === 0) {
    return new Set<ConversationId>();
  }

  const rows = await db
    .select({ id: table.id })
    .from(table)
    .where(
      and(
        inArray(table.id, [...ids]),
        eq(table.ownerId, ownerId),
        isNull(table.deletedAt)
      )
    );

  return new Set(rows.map((row) => row.id));
}

export async function chatForks(
  ownerId: string,
  id: ConversationId
): Promise<Fork[]> {
  const segments = await lineage(id);

  const root = segments.at(-1);

  const origin = root?.parent?.conversationId ?? root?.id ?? id;

  const children = await db
    .select({
      after: table.parentEntryId,
      id: table.id,
      original: table.parentId,
    })
    .from(table)
    .where(
      and(
        eq(table.ownerId, ownerId),
        isNull(table.deletedAt),
        or(
          and(eq(table.parentId, origin), isNull(table.parentEntryId)),
          ...segments.map((segment) =>
            and(
              eq(table.parentId, segment.id),
              segment.cutoff === undefined
                ? isNotNull(table.parentEntryId)
                : lte(table.parentEntryId, segment.cutoff)
            )
          )
        )
      )
    )
    .orderBy(table.id);

  const groups = new Map<string, Group>();

  for (const { after, id: chat, original } of children) {
    if (original === null) {
      continue;
    }

    const key = `${original}:${after}`;

    const group = groups.get(key) ?? { after, branches: [], original };

    groups.set(key, { ...group, branches: [...group.branches, chat] });
  }

  const live = await liveChats(
    ownerId,
    [...groups.values()].map(({ original }) => original)
  );

  return [...groups.values()]
    .map((group) => {
      const on = current(group, segments) ?? id;

      const chats = [...new Set([group.original, ...group.branches, on])]
        .toSorted((a, b) => a - b)
        .flatMap((chat) => {
          if (chat === on) {
            return [id];
          }

          return chat === group.original && !live.has(chat) ? [] : [chat];
        });

      return { after: group.after, chats };
    })
    .filter(({ chats }) => chats.length > 1)
    .toSorted((a, b) => (a.after ?? 0) - (b.after ?? 0));
}

export const branchSchema = z.discriminatedUnion('kind', [
  z.object({
    content: z.string().trim().min(1, 'A message needs text'),
    entryId: z.number().int().positive().transform(toEntryId),
    kind: z.literal('edit'),
  }),
  z.object({
    entryId: z.number().int().positive().transform(toEntryId),
    kind: z.literal('retry'),
    model: modelSchema.optional(),
  }),
]);

async function resend(
  source: Conversation,
  entry: EntryRecord,
  content: string
) {
  const agent = await harness().snapshot(
    AgentDoc,
    source.id,
    BACKGROUND_CONTEXT
  );

  const draft = { attachments: entryAttachments(entry), content };

  checkAttachments(
    agent?.model && models.getModel(agent.model.provider, agent.model.modelId),
    draft.attachments
  );

  return {
    change: agent?.model && {
      model: agent.model,
      thinkingLevel: agent.thinkingLevel,
    },
    start: (conversation: Conversation) => submitMessage(conversation, draft),
  };
}

async function regenerate(
  ownerId: string,
  model: z.infer<typeof modelSchema> | undefined
) {
  return {
    change:
      model &&
      modelChange(
        await findModel(model.provider, model.id),
        model.thinkingLevel
      ),
    start: async (conversation: Conversation) => {
      await checkSpend(ownerId);

      await conversation.submit({ type: 'continue' }, BACKGROUND_CONTEXT);
    },
  };
}

async function openBranch(parent: Parent, agent: AgentChange | undefined) {
  if (parent.entryId === null) {
    return harness().createConversation(
      { agent, ownership: { kind: 'ownerless' } },
      BACKGROUND_CONTEXT
    );
  }

  const origin = found(
    await harness().conversation(parent.conversationId, BACKGROUND_CONTEXT),
    'Conversation not found'
  );

  const branch = await origin.fork(
    parent.entryId,
    { agent, ownership: { kind: 'ownerless' } },
    BACKGROUND_CONTEXT
  );

  await branch.commit(async (tx) => {
    await rewindPlan(tx, branch.id);
    await rewindArtifacts(tx, branch.id);
  }, BACKGROUND_CONTEXT);

  return branch;
}

const roles = { edit: 'user', retry: 'assistant' } as const;

export async function branchChat(
  ownerId: string,
  source: Conversation,
  projectId: number | undefined,
  request: z.infer<typeof branchSchema>
) {
  const { entry, parent } = await branchPoint(
    source,
    request.entryId,
    roles[request.kind]
  );

  const plan =
    request.kind === 'edit'
      ? await resend(source, entry, request.content)
      : await regenerate(ownerId, request.model);

  const title = await harness().snapshot(
    TitleDoc,
    source.id,
    BACKGROUND_CONTEXT
  );

  const conversation = await openBranch(parent, plan.change);

  return startChat(
    ownerId,
    conversation,
    { parent, projectId, title: title?.title ?? undefined },
    async () => {
      const artifacts = await harness().snapshot(
        ArtifactsDoc,
        conversation.id,
        BACKGROUND_CONTEXT
      );

      await copyValues(
        ownerId,
        source.id,
        conversation.id,
        Object.keys(artifacts?.artifacts ?? {})
      );

      await plan.start(conversation);
    }
  );
}
