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

import { copySources } from '../app-data/sources';
import { copyValues } from '../app-data/state';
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
import { keepChat } from './actions';
import { running } from './activity';
import {
  checkAttachments,
  draftSchema,
  entryAttachments,
  submitMessage,
} from './messages';
import { answeringModel, currentAgent, settleModel } from './model';
import { type Place, markStarted, requestTitle, startChat } from './start';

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

async function messageAt(
  conversation: Conversation,
  entryId: EntryId,
  role: 'assistant' | 'user'
) {
  const target = await newestEntry(conversation, {
    maxEntryId: entryId,
    minEntryId: entryId,
  });

  return found(
    target?.model?.[0]?.role === role && target,
    'Message not found'
  );
}

async function versionOf(
  conversation: Conversation,
  entry: EntryRecord
): Promise<Descendant> {
  const previous = await newestEntry(conversation, {
    maxEntryId: toEntryId(entry.id - 1),
  });

  const relation = await relationOf(entry.conversationId);

  if (!previous) {
    return {
      kind: 'restart',
      parentId: startOf({ id: entry.conversationId, relation }),
    };
  }

  if (previous.conversationId !== entry.conversationId && isBranch(relation)) {
    return relation;
  }

  return {
    kind: 'version',
    parentEntryId: previous.id,
    parentId: previous.conversationId,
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

type BranchRequest = z.infer<typeof branchSchema> & { requestId?: string };

async function resend(
  source: Conversation,
  entry: EntryRecord,
  { content, requestId }: { content: string; requestId?: string }
) {
  const draft = {
    attachments: entryAttachments(entry),
    content,
    requestId,
    writer: { kind: 'owner' as const },
  };

  checkAttachments(await answeringModel(source.id), draft.attachments);

  return {
    change: await currentAgent(source),
    start: (conversation: Conversation) => submitMessage(conversation, draft),
  };
}

async function answeredWith(
  source: Conversation,
  { model }: EntryRecord
): Promise<AgentChange | undefined> {
  const message = model?.[0];

  if (message?.role !== 'assistant') {
    return undefined;
  }

  const agent = await currentAgent(source);

  const kept =
    agent?.model.modelId === message.model &&
    agent.model.provider === message.provider
      ? agent.thinkingLevel
      : null;

  const used =
    message.thinkingLevel === 'off' ? undefined : message.thinkingLevel;

  return {
    model: { modelId: message.model, provider: message.provider },
    thinkingLevel: used ?? kept,
  };
}

async function regenerate(
  ownerId: string,
  source: Conversation,
  entry: EntryRecord,
  { model, requestId }: Extract<BranchRequest, { kind: 'retry' }>
) {
  return {
    change: model
      ? await chosenChange(await workspaceOf(source.id), model)
      : await answeredWith(source, entry),
    start: async (conversation: Conversation) => {
      await checkSpend({
        userId: ownerId,
        workspaceId: await workspaceOf(source.id),
      });
      await settleModel(conversation);

      await conversation.submit(
        { requestId, type: 'continue' },
        BACKGROUND_CONTEXT
      );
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
    place = { kind: 'listed' },
    projectId,
    relation,
    requestId,
    start,
  }: {
    agent: AgentChange | undefined;
    place?: Place;
    projectId: number | undefined;
    relation: Descendant;
    requestId?: string;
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
      computer: await chatPlace(source.id),
      place,
      projectId,
      relation,
      requestId,
      title: place.kind === 'side' ? undefined : (title?.title ?? undefined),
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
    return messageAt(source, entryId, 'assistant');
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
    requestId,
  }: Extract<BranchRequest, { kind: 'side' }>
) {
  const entry = await messageAt(source, entryId, 'assistant');

  const chosen =
    model && (await findModel(await workspaceOf(source.id), model));

  checkAttachments(chosen ?? (await answeringModel(source.id)), attachments);

  await keepChat(source.id);

  return startBranch(ownerId, source, {
    agent: chosen
      ? modelChange(chosen, model.thinkingLevel)
      : await currentAgent(source),
    place: { kind: 'side', of: source.id },
    projectId,
    relation: {
      kind: 'side',
      parentEntryId: entryId,
      parentId: entry.conversationId,
    },
    requestId,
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
        requestId,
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
  { conversationId, id }: EntryRecord,
  requestId?: string
) {
  return startBranch(ownerId, source, {
    agent: await currentAgent(source),
    projectId,
    relation: { kind: 'fork', parentEntryId: id, parentId: conversationId },
    start: async (conversation) => {
      await conversation.commit(async (tx) => {
        (await tx.doc(TitleDoc, conversation.id)).after = id;
      }, BACKGROUND_CONTEXT);

      if (requestId !== undefined) {
        await markStarted(conversation.id, requestId);
      }
    },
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
  request: BranchRequest
) {
  if (request.kind === 'fork') {
    return forkFrom(
      ownerId,
      source,
      projectId,
      await forkPoint(source, request.entryId),
      request.requestId
    );
  }

  if (request.kind === 'side') {
    return startSide(ownerId, source, projectId, request);
  }

  const entry = await messageAt(source, request.entryId, roles[request.kind]);

  const relation = await versionOf(source, entry);

  const { change, start } =
    request.kind === 'edit'
      ? await resend(source, entry, request)
      : await regenerate(ownerId, source, entry, request);

  await keepChat(source.id);

  return startBranch(ownerId, source, {
    agent: change,
    projectId,
    relation,
    requestId: request.requestId,
    start,
  });
}
