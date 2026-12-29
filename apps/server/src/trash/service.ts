import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ConversationId } from '@earendil-works/pi-durable';
import { type TrashKind, trashKinds } from '@lab/protocol/details';

import { harness } from '../core/harness';
import { conversations } from './chats';
import { projects } from './projects';
import type { Trashable } from './trashable';

const claims = new Set<string>();

const trashables: Record<TrashKind, Trashable> = {
  conversation: conversations,
  project: projects,
};

function claimKey(kind: TrashKind, ownerId: string, id: number) {
  return `${ownerId}:${kind}:${id}`;
}

export async function moveToTrash(
  kind: TrashKind,
  ownerId: string,
  id: number,
  { running }: { running?: ConversationId } = {}
) {
  const chats = await trashables[kind].trash(ownerId, id);

  for (const chat of chats ?? []) {
    if (chat !== running) {
      const conversation = await harness().conversation(
        chat,
        BACKGROUND_CONTEXT
      );

      await conversation?.abort(BACKGROUND_CONTEXT);
    }
  }

  return chats;
}

async function claimed<T>(
  kind: TrashKind,
  ownerId: string,
  id: number,
  task: () => Promise<T>
): Promise<T | undefined> {
  const key = claimKey(kind, ownerId, id);

  if (claims.has(key)) {
    return undefined;
  }

  claims.add(key);

  try {
    return await task();
  } finally {
    claims.delete(key);
  }
}

export async function restoreFromTrash(
  kind: TrashKind,
  ownerId: string,
  id: number
) {
  const restored = await claimed(kind, ownerId, id, () =>
    trashables[kind].restore(ownerId, id)
  );

  return restored ?? false;
}

export function purgeFromTrash(kind: TrashKind, ownerId: string, id: number) {
  return claimed(kind, ownerId, id, () => trashables[kind].purge(ownerId, id));
}

export async function listTrash(ownerId: string) {
  const lists = await Promise.all(
    trashKinds.map(async (kind) =>
      (await trashables[kind].list(ownerId)).map((item) => ({ ...item, kind }))
    )
  );

  return lists
    .flat()
    .filter(({ id, kind }) => !claims.has(claimKey(kind, ownerId, id)))
    .toSorted((a, b) => b.deletedAt.getTime() - a.deletedAt.getTime())
    .map(({ deletedAt, id, kind, title }) => ({
      deletedAt: deletedAt.toISOString(),
      id,
      kind,
      title,
    }));
}

export async function emptyTrash(ownerId: string) {
  const chats = new Array<ConversationId>();

  for (const { id, kind } of await listTrash(ownerId)) {
    chats.push(...((await purgeFromTrash(kind, ownerId, id)) ?? []));
  }

  return chats;
}
