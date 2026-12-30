import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  type AgentChange,
  AgentDoc,
  type Conversation,
  type EntryId,
  type EntryRecord,
} from '@earendil-works/pi-durable';
import {
  ArtifactsDoc,
  TitleDoc,
  rewindArtifacts,
  rewindPlan,
  titleChat,
} from '@lab/harness';
import { modelSchema } from '@lab/protocol/schemas';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { copyValues } from '../artifacts/state';
import { harness } from '../core/harness';
import { toEntryId } from '../core/ids';
import { registry } from '../core/registry';
import { found } from '../http/found';
import { findModel, modelChange } from '../models/models';
import { chatPlace } from '../sandbox/place';
import { type Branch, type Parent, placeOf } from '../transcript/lineage';
import { latestMessage } from '../transcript/message-entry';
import { checkSpend } from '../usage/spend';
import { keepChat, startChat } from './actions';
import { running } from './activity';
import {
  checkAttachments,
  draftSchema,
  entryAttachments,
  submitMessage,
} from './messages';
import { answeringModel, settleModel } from './model';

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
    const own = previous.conversationId === entry.conversationId;

    return {
      branch: own ? null : (await placeOf(entry.conversationId)).branch,
      entry,
      parent: { conversationId: previous.conversationId, entryId: previous.id },
    };
  }

  const { parent } = await placeOf(entry.conversationId);

  return {
    branch: null,
    entry,
    parent: {
      conversationId:
        parent?.entryId === null ? parent.conversationId : entry.conversationId,
      entryId: null,
    },
  };
}

export const branchSchema = z.discriminatedUnion('kind', [
  z.object({
    entryId: z.number().int().positive().transform(toEntryId).optional(),
    kind: z.literal('fork'),
  }),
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
  draftSchema.extend({
    entryId: z.number().int().positive().transform(toEntryId),
    kind: z.literal('side'),
    model: modelSchema.optional(),
  }),
]);

async function currentAgent(source: Conversation) {
  const agent = await harness().snapshot(
    AgentDoc,
    source.id,
    BACKGROUND_CONTEXT
  );

  return (
    agent?.model && {
      model: agent.model,
      thinkingLevel: agent.thinkingLevel,
    }
  );
}

async function resend(
  source: Conversation,
  entry: EntryRecord,
  content: string
) {
  const draft = { attachments: entryAttachments(entry), content };

  checkAttachments(await answeringModel(source.id), draft.attachments);

  return {
    change: await currentAgent(source),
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
      await settleModel(conversation);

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

async function startBranch(
  ownerId: string,
  source: Conversation,
  {
    agent,
    aside = false,
    branch,
    parent,
    projectId,
    start,
  }: {
    agent: AgentChange | undefined;
    aside?: boolean;
    branch: Branch | null;
    parent: Parent;
    projectId: number | undefined;
    start: (conversation: Conversation) => Promise<unknown>;
  }
) {
  const title = await harness().snapshot(
    TitleDoc,
    source.id,
    BACKGROUND_CONTEXT
  );

  const conversation = await openBranch(parent, agent);

  return startChat(
    ownerId,
    conversation,
    {
      aside,
      branch: branch ?? undefined,
      computer: await chatPlace(source.id),
      parent,
      projectId,
      title: aside ? undefined : (title?.title ?? undefined),
    },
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

  const chosen = model && (await findModel(model.provider, model.id));

  checkAttachments(chosen ?? (await answeringModel(source.id)), attachments);

  await keepChat(source.id);

  return startBranch(ownerId, source, {
    agent: chosen
      ? modelChange(chosen, model.thinkingLevel)
      : await currentAgent(source),
    aside: true,
    branch: 'side',
    parent: { conversationId: entry.conversationId, entryId },
    projectId,
    start: async (conversation) => {
      await conversation.commit(async (tx) => {
        const doc = await tx.doc(TitleDoc, conversation.id);

        doc.after = entryId;
        doc.title = null;
        delete doc.task;
      }, BACKGROUND_CONTEXT);

      await submitMessage(conversation, { attachments, content });

      await titleChat(conversation, registry, BACKGROUND_CONTEXT);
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
    branch: 'fork',
    parent: { conversationId, entryId: id },
    projectId,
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

  const { branch, entry, parent } = await branchPoint(
    source,
    request.entryId,
    roles[request.kind]
  );

  const { change, start } =
    request.kind === 'edit'
      ? await resend(source, entry, request.content)
      : await regenerate(ownerId, request.model);

  return startBranch(ownerId, source, {
    agent: change,
    branch,
    parent,
    projectId,
    start,
  });
}
