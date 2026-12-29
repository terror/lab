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
} from '@lab/harness';
import { modelSchema } from '@lab/protocol/schemas';
import { z } from 'zod';

import { copyValues } from '../artifacts/state';
import { harness } from '../core/harness';
import { toEntryId } from '../core/ids';
import { found } from '../http/found';
import { findModel, modelChange } from '../models/models';
import { chatPlace } from '../sandbox/place';
import { type Parent, parentOf } from '../transcript/lineage';
import { checkSpend } from '../usage/spend';
import { startChat } from './actions';
import { checkAttachments, entryAttachments, submitMessage } from './messages';
import { answeringModel, settleModel } from './model';

export async function newestEntry(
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

  checkAttachments(await answeringModel(source.id), draft.attachments);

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
    {
      computer: await chatPlace(source.id),
      parent,
      projectId,
      title: title?.title ?? undefined,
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

      await plan.start(conversation);
    }
  );
}
