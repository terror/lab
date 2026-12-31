import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { completeHelper, helperModels, templates } from '@lab/harness';
import { TAKEAWAY_LENGTH } from '@lab/protocol/lengths';
import { and, eq } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { answeringModel } from '../chats/model';
import { db } from '../core/db';
import { report } from '../core/report';
import { plain } from '../core/text';
import { workspaceOf } from '../core/workspaces';
import { modelsFor } from '../models/models';
import { recordHelperUsage } from '../usage/helpers';
import { checkSpend } from '../usage/spend';

const REPLY_LENGTH = 8_000;

const TAKEAWAY_TOKENS = 100;

const TIMEOUT_MS = 10_000;

const table = schema.messageText;

function oneLine(text: string) {
  return plain(text).replace(/\s+/g, ' ').trim();
}

async function sumUp(id: ConversationId, reply: string, userId: string) {
  await checkSpend({ userId, workspaceId: await workspaceOf(id) });

  const model = await answeringModel(id);

  const models = await modelsFor(id);

  const answer = await completeHelper(
    models,
    helperModels(
      models,
      model && { modelId: model.id, provider: model.provider }
    ),
    {
      conversationId: id,
      input: reply.slice(0, REPLY_LENGTH),
      maxTokens: TAKEAWAY_TOKENS,
      onUsage: (message) => recordHelperUsage(id, 'alert', message, userId),
      prompt: templates.takeaway,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }
  );

  return answer?.message.stopReason === 'stop'
    ? oneLine(answer.text)
    : undefined;
}

export async function takeaway(
  { finishedAt, id }: { finishedAt: string; id: ConversationId },
  userId: string
) {
  try {
    const [reply] = await db
      .select({ text: table.text })
      .from(table)
      .where(
        and(
          eq(table.conversationId, id),
          eq(table.role, 'assistant'),
          eq(table.createdAt, new Date(finishedAt))
        )
      );

    if (!reply) {
      return undefined;
    }

    const text = oneLine(reply.text);

    return text.length > TAKEAWAY_LENGTH
      ? await sumUp(id, reply.text, userId)
      : text;
  } catch (error) {
    if (!(error instanceof HTTPException)) {
      report(error);
    }

    return undefined;
  }
}
