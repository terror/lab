import {
  type ConversationId,
  defineExtension,
} from '@earendil-works/pi-durable';
import { conversationTitle } from '@lab/client/chats';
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
  oneOf,
  opt,
  str,
  waitingTool,
} from '@lab/harness';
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
  description: 'Rename a chat in the sidebar.',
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
  description: 'Pin a chat to the top of the sidebar, or unpin it.',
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
  description:
    'Move a chat to the Trash. The user can restore it from Settings → Trash or with trash_restore.',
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
  description: 'List the chats and projects in the Trash.',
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
  description: 'Restore a chat or project from the Trash.',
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
  description:
    'Permanently delete a chat or project from the Trash. This cannot be undone, so the user must approve it.',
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

export const chats = defineExtension({
  name: 'lab.chats',
  tools: [chatDelete, chatPin, chatRename, trashList, trashPurge, trashRestore],
});
