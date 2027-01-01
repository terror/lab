import { conversationTitle } from '@lab/protocol/chats';
import { CHAT_TITLE_LENGTH } from '@lab/protocol/lengths';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import type { By } from '../actions/action';
import { handRouted } from '../actions/operation';
import { toConversationId } from '../core/ids';
import { found } from '../http/found';
import { requireProject } from '../projects/actions';
import { moveChat } from '../projects/service';
import {
  chatSummary,
  keepChat,
  pinChat,
  renameChat,
  trashChat,
} from './changes';

export const MISSING = 'Chat not found';

const anyChat = z.number().int().min(1).describe('The chat id.');

// An agent outside Lab isn't in a chat, so it has to say which one.
const outside = { asks: false, fields: { chat_id: anyChat } } as const;

const chatId = anyChat
  .optional()
  .describe('The chat id. Defaults to the chat you are in.');

function chatGiven({ chatId: current }: By, given: number | undefined) {
  if (given !== undefined) {
    return toConversationId(given);
  }

  if (current === undefined) {
    throw new HTTPException(400, { message: 'Pass a chat_id' });
  }

  return current;
}

export async function requireChat(ownerId: string, chat: number) {
  return found(await chatSummary(ownerId, toConversationId(chat)), MISSING);
}

export const chatRename = handRouted({
  effect: 'change',
  name: 'chat_rename',
  input: z.object({
    chat_id: chatId,
    title: z
      .string()
      .trim()
      .min(1)
      .max(CHAT_TITLE_LENGTH)
      .describe('The new title.'),
  }),
  run: async (by, { chat_id, title }) => ({
    chat: found(
      await renameChat(by.ownerId, chatGiven(by, chat_id), title),
      MISSING
    ),
  }),
  say: ({ chat }) =>
    `Renamed chat ${chat.id} to "${conversationTitle(chat.title)}".`,
  chats: { unasked: 'It can be renamed again' },
  agents: outside,
  commands: [{ name: 'chat_rename' }],
});

export const chatPin = handRouted({
  effect: 'change',
  name: 'chat_pin',
  input: z.object({
    chat_id: chatId,
    pinned: z.boolean().describe('True pins the chat, false unpins it.'),
  }),
  run: async (by, { chat_id, pinned }) => ({
    chat: found(
      await pinChat(by.ownerId, chatGiven(by, chat_id), pinned),
      MISSING
    ),
  }),
  say: ({ chat }) =>
    `${chat.pinned ? 'Pinned' : 'Unpinned'} "${conversationTitle(chat.title)}".`,
  chats: { unasked: 'It can be undone' },
  agents: outside,
  commands: [{ name: 'chat_pin' }, { name: 'chat_unpin' }],
});

export const chatDelete = handRouted({
  effect: 'remove',
  name: 'chat_delete',
  input: z.object({ chat_id: anyChat }),
  run: async ({ chatId: running, ownerId }, { chat_id }) => ({
    chat: found(
      await trashChat(ownerId, toConversationId(chat_id), { running }),
      MISSING
    ),
  }),
  say: ({ chat }) => `Moved "${conversationTitle(chat.title)}" to the Trash.`,
  chats: {
    before: async ({ ownerId }, { chat_id }) => ({
      done: { chat: await requireChat(ownerId, chat_id) },
    }),
    unasked: 'It can be put back from the Trash',
  },
  agents: { asks: 'Ask the user first.' },
  commands: [{ name: 'chat_delete' }],
});

export const chatMove = handRouted({
  effect: 'change',
  name: 'chat_move',
  input: z.object({
    chat_id: chatId,
    project_id: z.number().int().min(1).optional().describe('The project id.'),
  }),
  run: async (by, { chat_id, project_id }) => {
    const { ownerId } = by;

    const project =
      project_id === undefined
        ? null
        : await requireProject(ownerId, project_id);

    const chat = chatGiven(by, chat_id);

    const moved =
      (await moveChat(ownerId, chat, project_id ?? null)) &&
      (await chatSummary(ownerId, chat));

    if (moved) {
      await keepChat(chat);
    }

    const { id: movedId, title } = found(moved, MISSING);

    return { chat: { id: movedId, title }, project };
  },
  say: ({ chat, project }) =>
    project === null
      ? `Moved chat ${chat.id} out of its project.`
      : `Moved chat ${chat.id} into project ${project.id}.`,
  chats: { unasked: 'It can be moved back' },
  agents: outside,
  commands: [{ name: 'chat_move' }, { name: 'chat_take_out' }],
});
