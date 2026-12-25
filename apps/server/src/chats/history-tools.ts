import type { Context } from '@earendil-works/chord/context';
import {
  type ConversationId,
  type ToolExecutionApi,
  defineExtension,
} from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import {
  failure,
  readTool,
  listing,
  page,
  text,
  userDocs,
  int,
  obj,
  opt,
  str,
} from '@lab/harness';
import { and, asc, eq, lte, or } from 'drizzle-orm';
import { z } from 'zod';

import { db } from '../core/db';
import { toConversationId } from '../core/ids';
import { liveChat, requireChat, requireOwner } from '../core/records';
import { userTimezone } from '../core/timezone';
import { SEARCH_LENGTH } from '../lengths';
import { lineage } from './lineage';
import {
  type Period,
  chatsDuring,
  markedSnippet,
  searchMessages,
} from './message-search';

const HISTORY_READ_LENGTH = 100_000;

const table = schema.messageText;

const SEARCH_LIMIT = 8;

const LIST_LIMIT = 50;

async function readTranscript(
  conversationId: ConversationId,
  id: ConversationId
) {
  const ownerId = await requireOwner(conversationId);

  const [chat] = await db
    .select({ title: schema.conversation.title })
    .from(schema.conversation)
    .where(liveChat(ownerId, id));

  if (!chat) {
    return undefined;
  }

  const segments = await lineage(id);

  const messages = await db
    .select({ role: table.role, text: table.text })
    .from(table)
    .where(
      or(
        ...segments.map(({ cutoff, id: segment }) =>
          and(
            eq(table.conversationId, segment),
            cutoff === undefined ? undefined : lte(table.entryId, cutoff)
          )
        )
      )
    )
    .orderBy(asc(table.entryId));

  return {
    text: messages
      .map((message) => `${message.role}: ${message.text}`)
      .join('\n\n'),
    title: chat.title,
  };
}

export async function searchChats(
  conversationId: ConversationId,
  query: string | undefined,
  period: Period
) {
  const chat = await requireChat(conversationId);

  if (!query) {
    return chatsDuring(chat.ownerId, period, {
      exclude: chat.id,
      limit: LIST_LIMIT + 1,
    });
  }

  const matches = await searchMessages(chat.ownerId, query, {
    exclude: chat.id,
    limit: SEARCH_LIMIT + 1,
    period,
  });

  return matches.map(({ id, snippet, title, updatedAt }) => ({
    id,
    snippet: markedSnippet(snippet),
    title,
    updatedAt,
  }));
}

const DISABLED =
  'Referencing other chats is turned off. The user can turn it on in Settings → Memory.';

async function enabled(api: ToolExecutionApi, context: Context) {
  return (
    (
      await api.snapshot(
        userDocs.memory,
        await requireOwner(api.conversationId),
        context
      )
    )?.referenceChats === true
  );
}

function name(title: string | null) {
  return title ?? 'Untitled chat';
}

const isDate = (value: string) => z.iso.date().safeParse(value).success;

const search = readTool({
  name: 'chat_search',
  description: `Search the user's other chats for earlier discussions, or leave out query to list them newest first, up to ${LIST_LIMIT}, for example to summarize a week. Dates are days in the user's timezone. Returns chat ids to pass to chat_read. Only works when the user has turned on referencing other chats.`,
  parameters: obj({
    after: opt(
      str({
        description:
          'Only chats with messages on or after this day, like 2026-01-31.',
      })
    ),
    before: opt(
      str({
        description:
          'Only chats with messages on or before this day, like 2026-01-31.',
      })
    ),
    query: opt(
      str({
        description: 'Words or a phrase to look for.',
        maxLength: SEARCH_LENGTH,
        minLength: 1,
      })
    ),
  }),
  execute: async ({ after, before, query }, api, context) => {
    if (!(await enabled(api, context))) {
      return failure(DISABLED);
    }

    if (![after, before].every((day) => day === undefined || isDate(day))) {
      return failure('Write dates like 2026-01-31.');
    }

    const timezone = await userTimezone(api.conversationId, api, context);

    const found = await searchChats(api.conversationId, query, {
      after,
      before,
      timezone,
    });

    const limit = query ? SEARCH_LIMIT : LIST_LIMIT;

    const matches = found.slice(0, limit);

    const day = new Intl.DateTimeFormat('en-CA', { timeZone: timezone });

    return {
      details: { count: matches.length, matches },
      output: listing(matches, {
        empty: 'No matching chats.',
        line: ({ id, snippet, title, updatedAt }) =>
          `[${id}] ${name(title)} (${day.format(new Date(updatedAt))}): ${snippet}`,
        note:
          found.length > limit
            ? `Only the ${query ? 'best' : 'newest'} ${limit} are listed. Pass after or before to find others.`
            : undefined,
      }),
    };
  },
});

const read = readTool({
  name: 'chat_read',
  description: `Read one of the user's other chats by id, ${HISTORY_READ_LENGTH} characters at a time; pass offset to continue. Only works when the user has turned on referencing other chats.`,
  parameters: obj({
    id: int({ minimum: 1 }),
    offset: opt(int({ minimum: 0 })),
  }),
  execute: async ({ id, offset }, api, context) => {
    if (!(await enabled(api, context))) {
      return failure(DISABLED);
    }

    const transcript = await readTranscript(
      api.conversationId,
      toConversationId(id)
    );

    if (!transcript) {
      return failure(`No chat has the id ${id}.`);
    }

    const shown = page(transcript.text, offset ?? 0, HISTORY_READ_LENGTH, {
      next: (end) => `Call chat_read with offset ${end} to continue.`,
    });

    return {
      details: {
        end: shown.end,
        id,
        passage: shown.passage,
        start: shown.start,
        title: transcript.title,
        total: shown.total,
      },
      output: text(`${name(transcript.title)}\n\n${shown.text}`),
    };
  },
});

export const history = defineExtension({
  name: 'lab.history',
  tools: [search, read],
});
