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

import { db } from '../core/db';
import { toConversationId } from '../core/ids';
import {
  chatOf,
  conversationOwner,
  liveChat,
  requireOwner,
} from '../core/records';
import { SEARCH_LENGTH } from '../lengths';
import { lineage } from './lineage';
import { markedSnippet, searchMessages } from './message-search';

const HISTORY_READ_LENGTH = 100_000;

const table = schema.messageText;

const SEARCH_LIMIT = 8;

async function readTranscript(
  conversationId: ConversationId,
  id: ConversationId
) {
  const ownerId = await conversationOwner(conversationId);

  if (!ownerId) {
    return undefined;
  }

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
  query: string
) {
  const chat = await chatOf(conversationId);

  if (!chat) {
    return [];
  }

  const matches = await searchMessages(chat.ownerId, query, {
    exclude: chat.id,
    limit: SEARCH_LIMIT,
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

const search = readTool({
  name: 'chat_search',
  description:
    "Search the user's other chats for earlier discussions. Returns chat ids to pass to chat_read. Only works when the user has turned on referencing other chats.",
  parameters: obj({
    query: str({
      description: 'Words or a phrase to look for.',
      maxLength: SEARCH_LENGTH,
      minLength: 1,
    }),
  }),
  execute: async ({ query }, api, context) => {
    if (!(await enabled(api, context))) {
      return failure(DISABLED);
    }

    const matches = await searchChats(api.conversationId, query);

    return {
      details: { count: matches.length, matches },
      output: listing(matches, {
        empty: 'No matching chats.',
        line: ({ id, snippet, title, updatedAt }) =>
          `[${id}] ${name(title)} (${updatedAt.slice(0, 10)}): ${snippet}`,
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
