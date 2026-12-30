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
} from '@lab/harness';
import { conversationTitle } from '@lab/protocol/chats';
import {
  APPROVED,
  type Approval,
  type ChatSummary,
  type TrashEntry,
  type TrashKind,
  trashKinds,
} from '@lab/protocol/details';
import { CHAT_TITLE_LENGTH } from '@lab/protocol/lengths';
import { HTTPException } from 'hono/http-exception';

import { toConversationId } from '../core/ids';
import { isShared, requireConversation, requireOwner } from '../core/records';
import { dayFormat, userTimezone } from '../core/timezone';
import { projectOf } from '../projects/service';
import {
  listTrash,
  moveToTrash,
  purgeAll,
  purgeFromTrash,
  restoreFromTrash,
} from '../trash/service';
import { chatSummary, pinChat, renameChat } from './actions';
import { branchChat, forkBeforeAsked } from './branches';
import {
  changedPeople,
  nameList,
  namedPeople,
  peopleParameter,
} from './named-people';
import { shareChat } from './share';
import { chatPeople, setPeople } from './sharing';

const missingChat = 'No chat has that id.';

const chatId = int({
  description: 'The chat id. Defaults to this chat.',
  minimum: 1,
});

const kind = oneOf(trashKinds, {
  description: 'Whether the item is a chat or a project.',
});

const trashId = int({ description: 'The id from trash_list.', minimum: 1 });

const names = new Intl.ListFormat('en');

type Person = { id: string; name: string };

function sharingWords(shared: boolean, open: boolean) {
  if (!shared) {
    return 'They can’t read or write in it any more.';
  }

  return open
    ? 'They can read the whole chat, including what Lab looked up, and write in it.'
    : 'They can read the whole chat, including what Lab looked up, and write in it. You can’t make it private again.';
}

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

async function forkOf(
  ownerId: string,
  id: ConversationId,
  { asking }: { asking: boolean }
) {
  const source = await requireConversation(id);

  const projectId = (await projectOf(id))?.id;

  return asking
    ? forkBeforeAsked(ownerId, source, projectId)
    : branchChat(ownerId, source, projectId, { kind: 'fork' });
}

const chatFork = labTool({
  name: 'chat_fork',
  callers: ['model', 'tools'],
  parameters: obj({ chat_id: opt(chatId) }),
  execute: async (args, api) => {
    const ownerId = await requireOwner(api.conversationId);

    const id = toConversationId(args.chat_id ?? api.conversationId);

    const source = await chatSummary(ownerId, id);

    if (!source) {
      return failure(missingChat);
    }

    if (await isShared(id)) {
      return failure('A shared chat can’t be forked.');
    }

    try {
      const fork = await forkOf(ownerId, id, {
        asking: id === api.conversationId,
      });

      return fork === undefined
        ? failure('There is nothing in this chat to fork yet.')
        : chatResult(
            await chatSummary(ownerId, fork),
            (chat) =>
              `Forked "${conversationTitle(source.title)}" into the new chat ${chat.id}.`
          );
    } catch (error) {
      if (error instanceof HTTPException) {
        return failure(error.message);
      }

      throw error;
    }
  },
});

async function shareWith(
  ownerId: string,
  id: ConversationId,
  { picked, shared }: { picked: readonly Person[]; shared: boolean }
) {
  const now = changedPeople(
    (await chatPeople(ownerId, id)).people,
    picked,
    shared
  );

  const ids = now.map((person) => person.id);

  if (await isShared(id)) {
    await setPeople(ownerId, id, ids);
  } else {
    await shareChat(ownerId, await requireConversation(id), ids);
  }

  return now.map(({ name }) => name);
}

const chatShare = waitingTool({
  name: 'chat_share',
  parameters: obj({
    chat_id: int({ description: 'The chat id.', minimum: 1 }),
    people: peopleParameter,
    shared: bool({
      description: 'True to share it with them, false to remove them from it.',
    }),
  }),
  execute: async ({ chat_id, people, shared }, api, context) => {
    const ownerId = await requireOwner(api.conversationId);

    const id = toConversationId(chat_id);

    if (id === api.conversationId) {
      return failure(
        'This chat can’t be shared while you are answering in it. The user can share it from its menu.'
      );
    }

    const chat = await chatSummary(ownerId, id);

    if (!chat) {
      return failure(missingChat);
    }

    const open = await once(api, 'shared', context, () => isShared(id));

    if (!open && !shared) {
      return failure('That chat is not shared.');
    }

    const { people: picked, problem } = await namedPeople(ownerId, people);

    if (!picked) {
      return failure(problem);
    }

    const title = conversationTitle(chat.title);

    return whenApproved(
      requestApproval(api, context, {
        action: shared
          ? `Share “${title}” with ${nameList(picked)}`
          : `Remove ${nameList(picked)} from “${title}”`,
        summary: [sharingWords(shared, open)],
      }),
      'The user declined to change who is in it.',
      async () => {
        try {
          const now = await shareWith(ownerId, id, { picked, shared });

          return {
            details: { chat, people: now },
            output: text(
              now.length > 0
                ? `"${title}" is shared with ${names.format(now)}.`
                : `Nobody else is in "${title}" now.`
            ),
          };
        } catch (error) {
          if (error instanceof HTTPException) {
            return failure(error.message);
          }

          throw error;
        }
      }
    );
  },
});

const trashList = readTool({
  name: 'trash_list',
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

    const approval = await requestApproval(api, context, {
      action: `Delete “${conversationTitle(item.title)}” forever`,
      summary: [purges[args.kind]],
    });

    if (approval.decision !== APPROVED) {
      return {
        details: { approval, item },
        output: text('The user declined to delete it.'),
      };
    }

    const purge = await purgeFromTrash(args.kind, ownerId, args.id);

    if (purge.status !== 'purged') {
      return failure('Nothing in the Trash has that id.');
    }

    return purgedResult(
      await api.memo<Purged>('purged', { approval, item }, context)
    );
  },
});

const NAMED_ITEMS = 10;

function itemNames(items: readonly TrashEntry[]) {
  const named = items
    .slice(0, NAMED_ITEMS)
    .map(({ title }) => `“${conversationTitle(title)}”`);

  const rest = items.length - named.length;

  return names.format(rest > 0 ? [...named, `${rest} more`] : named);
}

const trashEmpty = waitingTool({
  name: 'trash_empty',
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
        const { failed, kept } = await purgeAll(ownerId, items);

        const deleted = items.filter(
          (item) => !failed.includes(item) && !kept.includes(item)
        );

        const left = [
          failed.length > 0 &&
            `Couldn’t delete ${itemNames(failed)}, still in the Trash.`,
          kept.length > 0 &&
            `Left ${itemNames(kept)} alone, no longer in the Trash.`,
        ].filter((note) => note !== false);

        if (deleted.length === 0) {
          return failure(['Nothing was deleted.', ...left].join(' '));
        }

        return {
          details: { items: deleted },
          output: text(
            [`Permanently deleted ${itemNames(deleted)}.`, ...left].join(' ')
          ),
        };
      }
    );
  },
});

export const chats = defineExtension({
  name: 'lab.chats',
  tools: [
    chatDelete,
    chatFork,
    chatPin,
    chatRename,
    chatShare,
    trashEmpty,
    trashList,
    trashPurge,
    trashRestore,
  ],
});
