import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Conversation } from '@earendil-works/pi-durable';
import { defineMiddleware } from 'hono/handler';
import { HTTPException } from 'hono/http-exception';

import { harness } from '../core/harness';
import { toConversationId } from '../core/ids';
import { lineage } from '../transcript/lineage';

export const ownedSubagent = defineMiddleware<{
  Variables: {
    conversation: Conversation;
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

  if (!subagent) {
    throw new HTTPException(404, { message: 'Subagent not found' });
  }

  c.set('subagent', subagent);

  await next();
});
