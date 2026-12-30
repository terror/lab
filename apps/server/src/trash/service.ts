import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ConversationId } from '@earendil-works/pi-durable';
import { assertNever } from '@lab/protocol/assert';
import { type TrashKind, trashKinds } from '@lab/protocol/details';

import { harness } from '../core/harness';
import { report } from '../core/report';
import { conversations } from './chats';
import { projects } from './projects';
import type { Purge, Trashable } from './trashable';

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

export async function purgeFromTrash(
  kind: TrashKind,
  ownerId: string,
  id: number
): Promise<Purge> {
  const purge = await claimed(kind, ownerId, id, () =>
    trashables[kind].purge(ownerId, id)
  );

  return purge ?? { status: 'kept' };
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

export async function purgeAll<T extends { id: number; kind: TrashKind }>(
  ownerId: string,
  items: readonly T[]
) {
  const chats = new Array<ConversationId>();
  const failed = new Array<T>();
  const kept = new Array<T>();

  for (const item of items) {
    try {
      const purge = await purgeFromTrash(item.kind, ownerId, item.id);

      switch (purge.status) {
        case 'purged':
          chats.push(...purge.chats);
          break;
        case 'kept':
          kept.push(item);
          break;
        case 'gone':
          break;
        default:
          assertNever(purge);
      }
    } catch (error) {
      report(error);
      failed.push(item);
    }
  }

  return { chats, failed, kept };
}

export async function emptyTrash(ownerId: string) {
  const { chats, failed } = await purgeAll(ownerId, await listTrash(ownerId));

  return { chats, failed: failed.length };
}
