import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Conversation } from '@earendil-works/pi-durable';
import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';

import { harness } from '../core/harness';
import { toConversationId } from '../core/ids';
import { lineage } from '../transcript/lineage';
import { isPrivate } from './private';

async function startedPrivate(
  subagent: Conversation,
  hiddenBefore: Date | undefined
) {
  const { items } = await subagent.entries(
    { order: 'ascending' },
    1,
    undefined,
    BACKGROUND_CONTEXT
  );

  return items.some((entry) => isPrivate(entry, hiddenBefore));
}

export const ownedSubagent = createMiddleware<{
  Variables: {
    conversation: Conversation;
    hiddenBefore: Date | undefined;
    subagent: Conversation;
  };
}>(async (c, next) => {
  const id = toConversationId(Number(c.req.param('agentId')));

  const record = await harness().commit(
    (tx) => tx.conversation(id),
    BACKGROUND_CONTEXT
  );

  const segments = await lineage(c.get('conversation').id);

  const started = segments.some(
    (segment) =>
      segment.id === record?.owner?.conversationId &&
      (segment.cutoff === undefined || id < segment.cutoff)
  );

  const subagent =
    started && (await harness().conversation(id, BACKGROUND_CONTEXT));

  if (!subagent || (await startedPrivate(subagent, c.get('hiddenBefore')))) {
    throw new HTTPException(404, { message: 'Subagent not found' });
  }

  c.set('subagent', subagent);

  await next();
});
