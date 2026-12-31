import { conversationTitle } from '@lab/protocol/chats';
import { type TrashKind, trashKinds } from '@lab/protocol/details';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { action } from '../actions/action';
import { dayFormat, ownerTimezone } from '../core/timezone';
import { found } from '../http/found';
import { listTrash, purgeFromTrash, restoreFromTrash } from './service';

export const MISSING = 'Not in the Trash';

const item = z.object({
  id: z.number().int().min(1).describe('The id from trash_list.'),
  kind: z.enum(trashKinds).describe('Whether the item is a chat or a project.'),
});

type Item = { id: number; kind: TrashKind };

async function findTrashed(ownerId: string, { id, kind }: Item) {
  const items = await listTrash(ownerId);

  return items.find((entry) => entry.kind === kind && entry.id === id);
}

export async function requireTrashed(ownerId: string, wanted: Item) {
  return found(await findTrashed(ownerId, wanted), MISSING);
}

export const trashList = action({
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
});

export const trashRestore = action({
  effect: 'change',
  name: 'trash_restore',
  input: item,
  run: async ({ ownerId }, input) => {
    const trashed = await requireTrashed(ownerId, input);

    found(await restoreFromTrash(input.kind, ownerId, input.id), MISSING);

    return { item: trashed };
  },
  say: ({ item: { id, kind } }) => `Restored ${kind} ${id}.`,
});

export const trashPurge = action({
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
});
