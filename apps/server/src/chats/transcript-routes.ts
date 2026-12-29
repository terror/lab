import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Conversation } from '@earendil-works/pi-durable';
import { Hono } from 'hono';
import { z } from 'zod';

import { toEntryId } from '../core/ids';
import { fileHeaders } from '../files/headers';
import { found } from '../http/found';
import { idParam, positiveId, searchText, validator } from '../http/validator';
import { ownedChat, readableChat } from './actions';
import { newestEntry } from './branches';
import { openingView, streamEvents } from './event-streams';
import { flushHistory } from './history';
import { imageAt } from './images';
import { findMessages } from './message-search';
import { withoutPrivate } from './private';
import { stripEntry } from './strip';
import { ownedSubagent } from './subagents';
import { traceChat } from './trace';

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

const findQuery = validator('query', z.object({ q: searchText }));

async function entryPage(
  conversation: Conversation,
  { limit, maxEntryId, minEntryId, order }: z.infer<typeof entriesSchema>,
  hiddenBefore: Date | undefined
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
    items: page.items.map((entry) => stripEntry(entry, hiddenBefore)),
    next: page.next,
  };
}

const transcript = new Hono()
  .get('/:id/view', idParam, readableChat, async (c) =>
    c.json(await openingView(c.var.conversation, c.var.hiddenBefore))
  )
  .get('/:id/entries', idParam, readableChat, entriesQuery, async (c) =>
    c.json(
      await entryPage(
        c.var.conversation,
        c.req.valid('query'),
        c.var.hiddenBefore
      )
    )
  )
  .get('/:id/trace', idParam, ownedChat, async (c) =>
    c.json({ steps: await traceChat(c.var.conversation) })
  )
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
    async (c) =>
      c.json(
        await entryPage(
          c.var.subagent,
          c.req.valid('query'),
          c.var.hiddenBefore
        )
      )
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

      const image = found(
        imageAt(entry && withoutPrivate(entry, c.var.hiddenBefore), index),
        'Image not found'
      );

      return c.body(
        Buffer.from(image.data, 'base64'),
        200,
        fileHeaders(image.mimeType)
      );
    }
  )
  .get('/:id/events', idParam, readableChat, eventsQuery, async (c) =>
    streamEvents(c, c.var.conversation, {
      chatId: c.var.conversation.id,
      from: c.req.valid('query').from,
      hiddenBefore: c.var.hiddenBefore,
      plans: true,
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
        hiddenBefore: c.var.hiddenBefore,
        plans: false,
        userId: c.get('user').id,
      })
  );

export default transcript;
