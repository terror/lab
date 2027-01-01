import { conversationTitle } from '@lab/protocol/chats';
import { type TrashKind, trashKinds } from '@lab/protocol/details';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { handRouted } from '../actions/operation';
import { dayFormat, ownerTimezone } from '../core/timezone';
import { found } from '../http/found';
import { listTrash, purgeFromTrash, restoreFromTrash } from './service';

export const MISSING = 'Not in the Trash';

const item = z.object({
  id: z.number().int().min(1).describe('The id from trash_list.'),
  kind: z.enum(trashKinds).describe('Whether the item is a chat or a project.'),
});

type Item = { id: number; kind: TrashKind };

const purges: Record<TrashKind, string> = {
  conversation: 'The chat will be permanently deleted.',
  project:
    'The project and its chats, files, and memories will be permanently deleted.',
};

async function findTrashed(ownerId: string, { id, kind }: Item) {
  const items = await listTrash(ownerId);

  return items.find((entry) => entry.kind === kind && entry.id === id);
}

async function requireTrashed(ownerId: string, wanted: Item) {
  return found(await findTrashed(ownerId, wanted), MISSING);
}

export const trashList = handRouted({
  effect: 'read',
  name: 'trash_list',
  input: z.object({}),
  run: async ({ ownerId }) => {
    const items = await listTrash(ownerId);

    return { count: items.length, items };
  },
  say: async ({ items }, { ownerId }) => {
    const day = dayFormat(await ownerTimezone(ownerId));

    return (
      items
        .map(
          ({ deletedAt, id, kind, title }) =>
            `[${kind} ${id}] ${conversationTitle(title)} (deleted ${day.format(new Date(deletedAt))})`
        )
        .join('\n') || 'The Trash is empty.'
    );
  },
  chats: { unasked: 'It only reads' },
  agents: { asks: false },
  commands: [{ name: 'trash_list' }],
});

// People can also restore or delete a side chat that went to the Trash with its
// chat, which trash_list leaves out, so those routes don't use what these do.
export const trashRestore = handRouted({
  effect: 'change',
  name: 'trash_restore',
  input: item,
  run: async ({ ownerId }, input) => {
    const trashed = await requireTrashed(ownerId, input);

    found(await restoreFromTrash(input.kind, ownerId, input.id), MISSING);

    return { item: trashed };
  },
  say: ({ item: { id, kind } }) => `Restored ${kind} ${id}.`,
  chats: { unasked: 'It can be moved to the Trash again' },
  agents: { asks: false },
  commands: [{ name: 'chat_restore' }, { name: 'project_restore' }],
});

export const trashPurge = handRouted({
  effect: 'remove',
  name: 'trash_purge',
  input: item,
  run: async ({ ownerId }, input) => {
    const trashed = await findTrashed(ownerId, input);

    const { status } = await purgeFromTrash(input.kind, ownerId, input.id);

    if (status !== 'purged') {
      throw new HTTPException(status === 'gone' ? 404 : 409, {
        message: MISSING,
      });
    }

    return { item: found(trashed, MISSING) };
  },
  say: ({ item: { id, kind } }) => `Permanently deleted ${kind} ${id}.`,
  chats: {
    before: async ({ ownerId }, input) => {
      const trashed = await requireTrashed(ownerId, input);

      return {
        approval: {
          request: {
            action: `Delete “${conversationTitle(trashed.title)}” forever`,
            summary: [purges[trashed.kind]],
          },
          when: 'always',
        },
        done: { item: trashed },
      };
    },
    declined: 'The user declined to delete it.',
    note: 'The user approves it first.',
  },
  agents: { asks: 'Ask the user first.' },
  commands: [{ name: 'chat_purge' }, { name: 'project_purge' }],
});
