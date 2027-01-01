import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Conversation } from '@earendil-works/pi-durable';
import { Hono } from 'hono';
import { z } from 'zod';

import { toEntryId } from '../core/ids';
import { fileHeaders } from '../files/headers';
import { findMessages } from '../history/message-search';
import { flushHistory } from '../history/pipeline';
import { traceChat } from '../history/trace';
import { found } from '../http/found';
import { idParam, positiveId, searchText, validator } from '../http/validator';
import { newestEntry } from '../transcript/entries';
import { ownedChat, readableChat } from '../transcript/gates';
import { running } from './activity';
import { streamAnswer } from './answer-stream';
import { chatEnding } from './ending';
import { openingView, streamEvents } from './event-streams';
import { imageAt } from './images';
import { stripEntry } from './strip';
import { ownedSubagent } from './subagents';

const imageParams = validator(
  'param',
  z.object({
    entryId: positiveId.transform(toEntryId),
    id: positiveId,
    index: z.coerce.number().int().min(0),
  })
);

const subagentParams = validator(
  'param',
  z.object({
    agentId: positiveId,
    id: positiveId,
  })
);

const entriesSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  maxEntryId: positiveId.transform(toEntryId).optional(),
  minEntryId: positiveId.transform(toEntryId).optional(),
  order: z.enum(['ascending', 'descending']).optional(),
});

const entriesQuery = validator('query', entriesSchema);

const eventsQuery = validator(
  'query',
  z.object({ from: positiveId.transform(toEntryId).optional() })
);

const answerQuery = validator(
  'query',
  z.object({ after: z.coerce.number().int().min(0).default(0) })
);

const findQuery = validator('query', z.object({ q: searchText }));

async function entryPage(
  conversation: Conversation,
  { limit, maxEntryId, minEntryId, order }: z.infer<typeof entriesSchema>
) {
  const page = await conversation.entries(
    {
      maxEntryId,
      minEntryId,
      order,
    },
    limit,
    undefined,
    BACKGROUND_CONTEXT
  );

  return {
    items: page.items.map(stripEntry),
    next: page.next,
  };
}

const transcript = new Hono()
  .get('/:id/view', idParam, readableChat, async (c) =>
    c.json(await openingView(c.var.conversation))
  )
  .get('/:id/entries', idParam, readableChat, entriesQuery, async (c) =>
    c.json(await entryPage(c.var.conversation, c.req.valid('query')))
  )
  .get('/:id/trace', idParam, ownedChat, async (c) => {
    const { conversation } = c.var;

    const [busy, ending, steps] = await Promise.all([
      running(),
      chatEnding(conversation.id),
      traceChat(conversation),
    ]);

    return c.json({
      ending: ending ?? null,
      running: busy.has(conversation.id),
      steps,
    });
  })
  .get('/:id/matches', idParam, readableChat, findQuery, async (c) => {
    await flushHistory();

    return c.json(
      await findMessages(c.var.conversation.id, c.req.valid('query').q)
    );
  })
  .get(
    '/:id/subagents/:agentId/entries',
    subagentParams,
    readableChat,
    ownedSubagent,
    entriesQuery,
    async (c) => c.json(await entryPage(c.var.subagent, c.req.valid('query')))
  )
  .get(
    '/:id/entries/:entryId/images/:index',
    imageParams,
    readableChat,
    async (c) => {
      const { entryId, index } = c.req.valid('param');

      const entry = await newestEntry(c.var.conversation, {
        maxEntryId: entryId,
        minEntryId: entryId,
      });

      const image = found(imageAt(entry, index), 'Image not found');

      return c.body(
        Buffer.from(image.data, 'base64'),
        200,
        fileHeaders(image.mimeType, !c.var.temporary)
      );
    }
  )
  .get('/:id/events', idParam, readableChat, eventsQuery, async (c) =>
    streamEvents(c, c.var.conversation, {
      chatId: c.var.conversation.id,
      from: c.req.valid('query').from,
      plans: true,
      userId: c.get('user').id,
    })
  )
  .get('/:id/answer', idParam, readableChat, answerQuery, async (c) =>
    streamAnswer(c, c.var.conversation, {
      after: c.req.valid('query').after,
      userId: c.get('user').id,
    })
  )
  .get(
    '/:id/subagents/:agentId/events',
    subagentParams,
    readableChat,
    ownedSubagent,
    eventsQuery,
    async (c) =>
      streamEvents(c, c.var.subagent, {
        chatId: c.var.conversation.id,
        from: c.req.valid('query').from,
        plans: false,
        userId: c.get('user').id,
      })
  );

export default transcript;
