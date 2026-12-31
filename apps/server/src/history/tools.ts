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
import { conversationTitle } from '@lab/protocol/chats';
import {
  CHAT_LIST_LIMIT,
  CHAT_READ_LENGTH,
  SEARCH_LENGTH,
} from '@lab/protocol/lengths';
import { and, asc, eq } from 'drizzle-orm';

import { db } from '../core/db';
import { toConversationId } from '../core/ids';
import {
  readableChats,
  requireChat,
  requireConversation,
  requireOwner,
} from '../core/records';
import { dayFormat, isDate, userTimezone } from '../core/timezone';
import { lineage, within } from '../transcript/lineage';
import { messageData, recentMessages } from '../transcript/message-entry';
import { type Period, findChats } from './message-search';

const table = schema.messageText;

const SEARCH_LIMIT = 8;

async function readTranscript(
  conversationId: ConversationId,
  id: ConversationId
) {
  const ownerId = await requireOwner(conversationId);

  const [chat] = await db
    .select({ title: schema.conversation.title })
    .from(schema.conversation)
    .where(and(eq(schema.conversation.id, id), readableChats(ownerId)));

  if (!chat) {
    return undefined;
  }

  const messages = await db
    .select({ role: table.role, text: table.text })
    .from(table)
    .where(within(await lineage(id), table))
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

  return findChats(chat.ownerId, query, {
    agents: false,
    exclude: chat.id,
    limit: (query ? SEARCH_LIMIT : CHAT_LIST_LIMIT) + 1,
    period,
  });
}

const DISABLED =
  'Referencing other chats is turned off. The user can turn it on in Settings → Memory.';

export async function referencesChats(api: ToolExecutionApi, context: Context) {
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

async function pointedAt(conversationId: ConversationId, id: number) {
  const chat = await requireChat(conversationId);

  const messages = await recentMessages(await requireConversation(chat.id));

  return messages.some((entry) => {
    const message = messageData(entry);

    return (
      message?.sender.kind === 'owner' &&
      message.pointers.some(
        (pointer) => pointer.kind === 'chat' && pointer.id === id
      )
    );
  });
}

const search = readTool({
  name: 'chat_search',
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
    if (!(await referencesChats(api, context))) {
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

    const limit = query ? SEARCH_LIMIT : CHAT_LIST_LIMIT;

    const matches = found.slice(0, limit);

    const day = dayFormat(timezone);

    return {
      details: { count: matches.length, matches },
      output: listing(matches, {
        empty: 'No matching chats.',
        line: ({ id, snippet, title, updatedAt }) =>
          `[${id}] ${conversationTitle(title)} (${day.format(new Date(updatedAt))}): ${snippet}`,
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
  parameters: obj({
    id: int({ minimum: 1 }),
    offset: opt(int({ minimum: 0 })),
  }),
  execute: async ({ id, offset }, api, context) => {
    const allowed =
      (await referencesChats(api, context)) ||
      (await pointedAt(api.conversationId, id));

    if (!allowed) {
      return failure(DISABLED);
    }

    const transcript = await readTranscript(
      api.conversationId,
      toConversationId(id)
    );

    if (!transcript) {
      return failure(`No chat has the id ${id}.`);
    }

    const shown = page(transcript.text, offset ?? 0, CHAT_READ_LENGTH, {
      next: (end) => `Call chat_read with offset ${end} to continue.`,
    });

    return {
      details: {
        id,
        title: transcript.title,
        ...shown.details,
      },
      output: text(`${conversationTitle(transcript.title)}\n\n${shown.text}`),
    };
  },
});

export const history = defineExtension({
  name: 'lab.history',
  tools: [search, read],
});
