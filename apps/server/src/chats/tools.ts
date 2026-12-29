import {
  type ConversationId,
  defineExtension,
} from '@earendil-works/pi-durable';
import {
  failure,
  labTool,
  readTool,
  listing,
  requestApproval,
  text,
  bool,
  int,
  obj,
  once,
  oneOf,
  opt,
  str,
  waitingTool,
  whenApproved,
  descriptions,
} from '@lab/harness';
import { conversationTitle } from '@lab/protocol/chats';
import {
  type Approval,
  type ChatSummary,
  type TrashEntry,
  type TrashKind,
  trashKinds,
} from '@lab/protocol/details';
import { CHAT_TITLE_LENGTH } from '@lab/protocol/lengths';

import { toConversationId } from '../core/ids';
import { requireOwner } from '../core/records';
import { dayFormat, userTimezone } from '../core/timezone';
import {
  listTrash,
  moveToTrash,
  purgeFromTrash,
  restoreFromTrash,
} from '../trash/service';
import { chatSummary, pinChat, renameChat } from './actions';

const missingChat = 'No chat has that id.';

const chatId = int({
  description: 'The chat id. Defaults to this chat.',
  minimum: 1,
});

const kind = oneOf(trashKinds, {
  description: 'Whether the item is a chat or a project.',
});

const trashId = int({ description: 'The id from trash_list.', minimum: 1 });

type Purged = { approval: Approval; item: TrashEntry };

const purges: Record<TrashKind, string> = {
  conversation: 'The chat will be permanently deleted.',
  project:
    'The project and its chats, files, and memories will be permanently deleted.',
};

function purgedResult(purged: Purged) {
  return {
    details: purged,
    output: text(`Permanently deleted ${purged.item.kind} ${purged.item.id}.`),
  };
}

function chatResult(
  chat: ChatSummary | undefined,
  done: (chat: ChatSummary) => string
) {
  return chat
    ? { details: { chat }, output: text(done(chat)) }
    : failure(missingChat);
}

async function trashChat(conversationId: ConversationId, id: ConversationId) {
  const ownerId = await requireOwner(conversationId);

  const chat = await chatSummary(ownerId, id);

  const trashed =
    chat &&
    (await moveToTrash('conversation', ownerId, id, {
      running: conversationId,
    }));

  return trashed ? chat : undefined;
}

const chatRename = labTool({
  name: 'chat_rename',
  trims: ['title'],
  description: descriptions.chatRename,
  callers: ['model', 'tools'],
  parameters: obj({
    chat_id: opt(chatId),
    title: str({
      description: 'The new title.',
      maxLength: CHAT_TITLE_LENGTH,
      minLength: 1,
    }),
  }),
  execute: async (args, api) =>
    chatResult(
      await renameChat(
        await requireOwner(api.conversationId),
        toConversationId(args.chat_id ?? api.conversationId),
        args.title
      ),
      (chat) => `Renamed chat ${chat.id} to "${conversationTitle(chat.title)}".`
    ),
});

const chatPin = labTool({
  name: 'chat_pin',
  description: descriptions.chatPin,
  callers: ['model', 'tools'],
  parameters: obj({
    chat_id: opt(chatId),
    pinned: bool({ description: 'True pins the chat, false unpins it.' }),
  }),
  execute: async (args, api) =>
    chatResult(
      await pinChat(
        await requireOwner(api.conversationId),
        toConversationId(args.chat_id ?? api.conversationId),
        args.pinned
      ),
      (chat) =>
        `${chat.pinned ? 'Pinned' : 'Unpinned'} "${conversationTitle(chat.title)}".`
    ),
});

const chatDelete = labTool({
  name: 'chat_delete',
  description: descriptions.chatDelete,
  callers: ['model', 'tools'],
  parameters: obj({
    chat_id: int({ description: 'The chat id.', minimum: 1 }),
  }),
  execute: async (args, api) =>
    chatResult(
      await trashChat(api.conversationId, toConversationId(args.chat_id)),
      (chat) => `Moved "${conversationTitle(chat.title)}" to the Trash.`
    ),
});

const trashList = readTool({
  name: 'trash_list',
  description: descriptions.trashList,
  parameters: obj({}),
  execute: async (_args, api, context) => {
    const items = await listTrash(await requireOwner(api.conversationId));

    const day = dayFormat(await userTimezone(api.conversationId, api, context));

    return {
      details: { count: items.length, items },
      output: listing(items, {
        empty: 'The Trash is empty.',
        line: (item) =>
          `[${item.kind} ${item.id}] ${conversationTitle(item.title)} (deleted ${day.format(new Date(item.deletedAt))})`,
      }),
    };
  },
});

const trashRestore = labTool({
  name: 'trash_restore',
  description: descriptions.trashRestore,
  callers: ['model', 'tools'],
  parameters: obj({ id: trashId, kind }),
  execute: async (args, api) => {
    const ownerId = await requireOwner(api.conversationId);

    const item = (await listTrash(ownerId)).find(
      (entry) => entry.kind === args.kind && entry.id === args.id
    );

    return item && (await restoreFromTrash(args.kind, ownerId, args.id))
      ? {
          details: { item },
          output: text(`Restored ${args.kind} ${args.id}.`),
        }
      : failure('Nothing in the Trash has that id.');
  },
});

const trashPurge = waitingTool({
  name: 'trash_purge',
  description: descriptions.trashPurge,
  parameters: obj({ id: trashId, kind }),
  execute: async (args, api, context) => {
    const purged = await api.memo<Purged>('purged', context);

    if (purged) {
      return purgedResult(purged);
    }

    const ownerId = await requireOwner(api.conversationId);

    const item = (await listTrash(ownerId)).find(
      (entry) => entry.kind === args.kind && entry.id === args.id
    );

    if (!item) {
      return failure('Nothing in the Trash has that id.');
    }

    const { approval, approved } = await requestApproval(api, context, {
      action: `Delete “${conversationTitle(item.title)}” forever`,
      summary: [purges[args.kind]],
    });

    if (!approved) {
      return {
        details: { approval, item },
        output: text('The user declined to delete it.'),
      };
    }

    if (!(await purgeFromTrash(args.kind, ownerId, args.id))) {
      return failure('Nothing in the Trash has that id.');
    }

    return purgedResult(
      await api.memo<Purged>('purged', { approval, item }, context)
    );
  },
});

const NAMED_ITEMS = 10;

const names = new Intl.ListFormat('en');

function itemNames(items: readonly TrashEntry[]) {
  const named = items
    .slice(0, NAMED_ITEMS)
    .map(({ title }) => `“${conversationTitle(title)}”`);

  const rest = items.length - named.length;

  return names.format(rest > 0 ? [...named, `${rest} more`] : named);
}

const trashEmpty = waitingTool({
  name: 'trash_empty',
  description: descriptions.trashEmpty,
  parameters: obj({}),
  execute: async (_args, api, context) => {
    const ownerId = await requireOwner(api.conversationId);

    const items = await once(api, 'items', context, () => listTrash(ownerId));

    if (items.length === 0) {
      return failure('The Trash is already empty.');
    }

    const inside = items.some((item) => item.kind === 'project')
      ? ', with everything in the deleted projects'
      : '';

    return whenApproved(
      requestApproval(api, context, {
        action: 'Empty the Trash',
        summary: [
          itemNames(items),
          `${items.length} ${items.length === 1 ? 'item' : 'items'} will be permanently deleted${inside}. Any apps they made stay in your Library.`,
        ],
      }),
      'The user declined to empty the Trash.',
      async () => {
        for (const item of items) {
          await purgeFromTrash(item.kind, ownerId, item.id);
        }

        return {
          details: { items },
          output: text(`Permanently deleted ${itemNames(items)}.`),
        };
      }
    );
  },
});

export const chats = defineExtension({
  name: 'lab.chats',
  tools: [
    chatDelete,
    chatPin,
    chatRename,
    trashEmpty,
    trashList,
    trashPurge,
    trashRestore,
  ],
});
