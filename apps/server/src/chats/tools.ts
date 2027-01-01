import { defineExtension } from '@earendil-works/pi-durable';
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
  waitingTool,
  whenApproved,
} from '@lab/harness';
import { conversationTitle } from '@lab/protocol/chats';

import { agentTool } from '../actions/agent-tool';
import { toConversationId } from '../core/ids';
import { isShared, requireConversation, requireOwner } from '../core/records';
import { refused } from '../http/refused';
import { projectOf } from '../projects/service';
import {
  MISSING,
  chatDelete,
  chatMove,
  chatPin,
  chatRename,
  requireChat,
} from './actions';
import { branchChat, forkBeforeAsked } from './branches';
import { chatSummary } from './changes';
import { list, nameList, namedPeople, peopleParameter } from './named-people';
import { shareWith } from './share';

const chatId = int({
  description: 'The chat id. Defaults to this chat.',
  minimum: 1,
});

function sharingWords(shared: boolean, open: boolean) {
  if (!shared) {
    return 'They can’t read or write in it any more.';
  }

  return open
    ? 'They can read the whole chat, including what Lab looked up, and write in it.'
    : 'They can read the whole chat, including what Lab looked up, and write in it. You can’t make it private again.';
}

const deleting = agentTool(chatDelete, {
  before: async ({ ownerId }, { chat_id }) => ({
    done: { chat: await requireChat(ownerId, chat_id) },
  }),
});

const chatFork = labTool({
  name: 'chat_fork',
  callers: ['model', 'tools'],
  parameters: obj({ chat_id: opt(chatId) }),
  execute: async (args, api) => {
    const ownerId = await requireOwner(api.conversationId);

    const id = toConversationId(args.chat_id ?? api.conversationId);

    try {
      const { title } = await requireChat(ownerId, id);

      if (await isShared(id)) {
        return failure('A shared chat can’t be forked.');
      }

      const source = await requireConversation(id);

      const projectId = (await projectOf(id))?.id;

      const fork =
        id === api.conversationId
          ? await forkBeforeAsked(ownerId, source, projectId)
          : await branchChat(ownerId, source, projectId, { kind: 'fork' });

      if (fork === undefined) {
        return failure('There is nothing in this chat to fork yet.');
      }

      const chat = await requireChat(ownerId, fork);

      return {
        details: { chat },
        output: text(
          `Forked "${conversationTitle(title)}" into the new chat ${chat.id}.`
        ),
      };
    } catch (error) {
      return refused(error);
    }
  },
});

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
      return failure(MISSING);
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
          const now = await shareWith(ownerId, await requireConversation(id), {
            picked,
            shared,
          });

          return {
            details: { chat, people: now },
            output: text(
              now.length > 0
                ? `"${title}" is shared with ${list.format(now)}.`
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
  tools: [
    deleting,
    chatFork,
    agentTool(chatMove),
    agentTool(chatPin),
    agentTool(chatRename),
    chatShare,
  ],
});
