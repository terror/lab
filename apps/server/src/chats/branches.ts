import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type {
  AgentChange,
  Conversation,
  EntryId,
  EntryRecord,
} from '@earendil-works/pi-durable';
import {
  ArtifactsDoc,
  TitleDoc,
  rewindArtifacts,
  rewindPlan,
} from '@lab/harness';
import { modelSchema } from '@lab/protocol/schemas';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { copySources } from '../artifacts/sources';
import { copyValues } from '../artifacts/state';
import { harness } from '../core/harness';
import { toEntryId } from '../core/ids';
import { requireChat } from '../core/records';
import { workspaceOf } from '../core/workspaces';
import { found } from '../http/found';
import { chosenChange, findModel, modelChange } from '../models/models';
import { chatPlace } from '../sandbox/place';
import {
  type Descendant,
  isBranch,
  relationOf,
  startOf,
} from '../transcript/lineage';
import { latestMessage } from '../transcript/message-entry';
import { checkSpend } from '../usage/spend';
import { keepChat, requestTitle, startChat } from './actions';
import { running } from './activity';
import {
  checkAttachments,
  draftSchema,
  entryAttachments,
  submitMessage,
} from './messages';
import { answeringModel, currentAgent, settleModel } from './model';

export async function newestEntry(
  conversation: Conversation,
  { maxEntryId, minEntryId }: { maxEntryId?: EntryId; minEntryId?: EntryId }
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
): Promise<{ entry: EntryRecord; relation: Descendant }> {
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

  const relation = await relationOf(entry.conversationId);

  if (!previous) {
    const parentId = startOf({ id: entry.conversationId, relation });

    return { entry, relation: { kind: 'restart', parentId } };
  }

  if (previous.conversationId !== entry.conversationId && isBranch(relation)) {
    return { entry, relation };
  }

  return {
    entry,
    relation: {
      kind: 'version',
      parentEntryId: previous.id,
      parentId: previous.conversationId,
    },
  };
}

const givenEntry = z.number().int().positive().transform(toEntryId);

export const branchSchema = z.discriminatedUnion('kind', [
  z.object({
    entryId: givenEntry.optional(),
    kind: z.literal('fork'),
  }),
  z.object({
    content: z.string().trim().min(1, 'A message needs text'),
    entryId: givenEntry,
    kind: z.literal('edit'),
  }),
  z.object({
    entryId: givenEntry,
    kind: z.literal('retry'),
    model: modelSchema.optional(),
  }),
  draftSchema.extend({
    entryId: givenEntry,
    kind: z.literal('side'),
    model: modelSchema.optional(),
  }),
]);

async function resend(
  source: Conversation,
  entry: EntryRecord,
  content: string
) {
  const draft = {
    attachments: entryAttachments(entry),
    content,
    writer: { kind: 'owner' as const },
  };

  checkAttachments(await answeringModel(source.id), draft.attachments);

  return {
    change: await currentAgent(source),
    start: (conversation: Conversation) => submitMessage(conversation, draft),
  };
}

async function regenerate(
  ownerId: string,
  source: Conversation,
  model: z.infer<typeof modelSchema> | undefined
) {
  return {
    change: model && (await chosenChange(await workspaceOf(source.id), model)),
    start: async (conversation: Conversation) => {
      await checkSpend(ownerId);
      await settleModel(conversation);

      await conversation.submit({ type: 'continue' }, BACKGROUND_CONTEXT);
    },
  };
}

async function openBranch(
  relation: Descendant,
  agent: AgentChange | undefined
) {
  if (relation.kind === 'restart') {
    return harness().createConversation(
      { agent, ownership: { kind: 'ownerless' } },
      BACKGROUND_CONTEXT
    );
  }

  const origin = found(
    await harness().conversation(relation.parentId, BACKGROUND_CONTEXT),
    'Conversation not found'
  );

  const branch = await origin.fork(
    relation.parentEntryId,
    { agent, ownership: { kind: 'ownerless' } },
    BACKGROUND_CONTEXT
  );

  await branch.commit(async (tx) => {
    await rewindPlan(tx, branch.id);
    await rewindArtifacts(tx, branch.id);
  }, BACKGROUND_CONTEXT);

  return branch;
}

async function startBranch(
  ownerId: string,
  source: Conversation,
  {
    agent,
    aside = false,
    projectId,
    relation,
    start,
  }: {
    agent: AgentChange | undefined;
    aside?: boolean;
    projectId: number | undefined;
    relation: Descendant;
    start: (conversation: Conversation) => Promise<unknown>;
  }
) {
  const title = await harness().snapshot(
    TitleDoc,
    source.id,
    BACKGROUND_CONTEXT
  );

  const { workspaceId } = await requireChat(source.id);

  const conversation = await openBranch(relation, agent);

  return startChat(
    ownerId,
    conversation,
    {
      aside,
      computer: await chatPlace(source.id),
      openedInId: aside ? source.id : undefined,
      projectId,
      relation,
      title: aside ? undefined : (title?.title ?? undefined),
      workspaceId,
    },
    async () => {
      const artifacts = await harness().snapshot(
        ArtifactsDoc,
        conversation.id,
        BACKGROUND_CONTEXT
      );

      const copied = Object.keys(artifacts?.artifacts ?? {});

      await copyValues(ownerId, source.id, conversation.id, copied);
      await copySources(ownerId, source.id, conversation.id, copied);

      await start(conversation);
    }
  );
}

async function forkPoint(source: Conversation, entryId: EntryId | undefined) {
  if (entryId !== undefined) {
    return (await branchPoint(source, entryId, 'assistant')).entry;
  }

  if ((await running()).has(source.id)) {
    throw new HTTPException(409, {
      message: 'Lab is still answering. Fork this chat when it’s done.',
    });
  }

  return found(await newestEntry(source, {}), 'Message not found');
}

async function startSide(
  ownerId: string,
  source: Conversation,
  projectId: number | undefined,
  {
    attachments,
    content,
    entryId,
    model,
  }: Extract<z.infer<typeof branchSchema>, { kind: 'side' }>
) {
  const { entry } = await branchPoint(source, entryId, 'assistant');

  const chosen =
    model && (await findModel(await workspaceOf(source.id), model));

  checkAttachments(chosen ?? (await answeringModel(source.id)), attachments);

  await keepChat(source.id);

  return startBranch(ownerId, source, {
    agent: chosen
      ? modelChange(chosen, model.thinkingLevel)
      : await currentAgent(source),
    aside: true,
    projectId,
    relation: {
      kind: 'side',
      parentEntryId: entryId,
      parentId: entry.conversationId,
    },
    start: async (conversation) => {
      await conversation.commit(async (tx) => {
        const doc = await tx.doc(TitleDoc, conversation.id);

        doc.after = entryId;
        doc.title = null;
        delete doc.task;
      }, BACKGROUND_CONTEXT);

      await submitMessage(conversation, {
        attachments,
        content,
        writer: { kind: 'owner' },
      });

      await requestTitle(conversation);
    },
  });
}

async function forkFrom(
  ownerId: string,
  source: Conversation,
  projectId: number | undefined,
  { conversationId, id }: EntryRecord
) {
  return startBranch(ownerId, source, {
    agent: await currentAgent(source),
    projectId,
    relation: { kind: 'fork', parentEntryId: id, parentId: conversationId },
    start: (conversation) =>
      conversation.commit(async (tx) => {
        (await tx.doc(TitleDoc, conversation.id)).after = id;
      }, BACKGROUND_CONTEXT),
  });
}

export async function forkBeforeAsked(
  ownerId: string,
  source: Conversation,
  projectId: number | undefined
) {
  const asked = await latestMessage(source);

  const previous =
    asked &&
    (await newestEntry(source, { maxEntryId: toEntryId(asked.id - 1) }));

  return previous && forkFrom(ownerId, source, projectId, previous);
}

const roles = { edit: 'user', retry: 'assistant' } as const;

export async function branchChat(
  ownerId: string,
  source: Conversation,
  projectId: number | undefined,
  request: z.infer<typeof branchSchema>
) {
  if (request.kind === 'fork') {
    return forkFrom(
      ownerId,
      source,
      projectId,
      await forkPoint(source, request.entryId)
    );
  }

  if (request.kind === 'side') {
    return startSide(ownerId, source, projectId, request);
  }

  const { entry, relation } = await branchPoint(
    source,
    request.entryId,
    roles[request.kind]
  );

  const { change, start } =
    request.kind === 'edit'
      ? await resend(source, entry, request.content)
      : await regenerate(ownerId, source, request.model);

  await keepChat(source.id);

  return startBranch(ownerId, source, {
    agent: change,
    projectId,
    relation,
    start,
  });
}
