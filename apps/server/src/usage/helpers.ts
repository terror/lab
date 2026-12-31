import type { AssistantMessage } from '@earendil-works/pi-ai';
import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import type { HelperKind } from '@lab/harness';

import { db } from '../core/db';
import { chatOf } from '../core/records';
import { report } from '../core/report';
import { retrying } from '../core/retry';
import { chatPayer } from '../transcript/payer';

type UsageEvent = typeof schema.usageEvent.$inferInsert;

export function charge({
  cost,
  input = 0,
  kind,
  model,
  output = 0,
  provider,
}: {
  cost: number;
  input?: number;
  kind: NonNullable<UsageEvent['kind']>;
  model: string;
  output?: number;
  provider: string;
}) {
  return {
    cacheRead: 0,
    cacheWrite: 0,
    cost,
    createdAt: new Date(),
    input,
    kind,
    model,
    output,
    provider,
  };
}

export function usageFields({
  model,
  provider,
  timestamp,
  usage,
}: AssistantMessage) {
  return {
    cacheRead: usage.cacheRead,
    cacheWrite: usage.cacheWrite,
    cost: usage.cost.total,
    createdAt: new Date(timestamp),
    input: usage.input,
    model,
    output: usage.output,
    provider,
  };
}

export async function recordUsage(
  conversationId: ConversationId,
  event: Omit<UsageEvent, 'conversationId' | 'ownerId' | 'workspaceId'>,
  payer?: string
) {
  const chat = await chatOf(conversationId);

  if (!chat) {
    return;
  }

  const ownerId = payer ?? (await chatPayer(chat))?.userId;

  if (ownerId !== undefined) {
    await db.insert(schema.usageEvent).values({
      ...event,
      conversationId: chat.id,
      ownerId,
      workspaceId: chat.workspaceId,
    });
  }
}

const queue = retrying();

export function recordHelperUsage(
  conversationId: ConversationId,
  kind: HelperKind,
  message: AssistantMessage,
  payer?: string
) {
  if (message.stopReason === 'error') {
    report(
      new Error(
        `${message.provider}/${message.model}: ${message.errorMessage ?? 'no reason given'}`
      ),
      `The ${kind} helper failed`
    );
  }

  queue.run(() =>
    recordUsage(conversationId, { ...usageFields(message), kind }, payer)
  );
}

export const flushHelperUsage = queue.flush;
