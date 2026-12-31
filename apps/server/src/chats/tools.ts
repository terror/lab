import {
  type ConversationId,
  defineExtension,
} from '@earendil-works/pi-durable';
import {
  failure,
  labTool,
  requestApproval,
  text,
  bool,
  int,
  obj,
  once,
  opt,
  str,
  waitingTool,
  whenApproved,
} from '@lab/harness';
import { conversationTitle } from '@lab/protocol/chats';
import type { ChatSummary } from '@lab/protocol/details';
import { CHAT_TITLE_LENGTH } from '@lab/protocol/lengths';

import { toConversationId } from '../core/ids';
import { isShared, requireConversation, requireOwner } from '../core/records';
import { refused } from '../http/refused';
import { projectOf } from '../projects/service';
import { chatSummary, pinChat, renameChat, trashChat } from './actions';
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

function chatResult(
  chat: ChatSummary | undefined,
  done: (chat: ChatSummary) => string
) {
  return chat
    ? { details: { chat }, output: text(done(chat)) }
    : failure(missingChat);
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
      await trashChat(
        await requireOwner(api.conversationId),
        toConversationId(args.chat_id),
        { running: api.conversationId }
      ),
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
      return refused(error);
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
          return refused(error);
        }
      }
    );
  },
});

export const chats = defineExtension({
  name: 'lab.chats',
  tools: [chatDelete, chatFork, chatPin, chatRename, chatShare],
});
