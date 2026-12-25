import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import type { LibraryEntry } from '@lab/harness';
import { and, desc, eq, isNull } from 'drizzle-orm';

import { assertNever } from '../assert';
import { db } from '../core/db';
import { chatOf, contains, conversationOwner, isShared } from '../core/records';

const table = schema.libraryItem;

const SEARCH_LIMIT = 20;

type LibraryContent =
  | { kind: 'binary'; name: string; size: number }
  | { kind: 'file'; name: string; text: string }
  | { data: string; kind: 'image'; mimeType: string; name: string };

export async function readLibrary(
  conversationId: ConversationId,
  id: number
): Promise<LibraryContent | undefined> {
  const chat = await chatOf(conversationId);

  if (!chat) {
    return undefined;
  }

  const shared = await isShared(chat.id);

  const [item] = await db
    .select({
      content: table.content,
      kind: table.kind,
      mimeType: table.mimeType,
      name: table.name,
      size: table.size,
    })
    .from(table)
    .where(
      and(
        eq(table.id, id),
        eq(table.ownerId, chat.ownerId),
        shared ? eq(table.conversationId, chat.id) : undefined
      )
    );

  if (!item) {
    return undefined;
  }

  const bytes = Buffer.from(item.content);

  switch (item.kind) {
    case 'file':
      return bytes.byteLength === 0 && item.size > 0
        ? { kind: 'binary', name: item.name, size: item.size }
        : { kind: 'file', name: item.name, text: bytes.toString('utf8') };
    case 'image':
      return {
        data: bytes.toString('base64'),
        kind: 'image',
        mimeType: item.mimeType,
        name: item.name,
      };
    default:
      return assertNever(item.kind);
  }
}

export async function searchLibrary(
  conversationId: ConversationId,
  { kind, search }: { kind?: LibraryEntry['kind']; search?: string }
): Promise<LibraryEntry[]> {
  const ownerId = await conversationOwner(conversationId);

  if (!ownerId) {
    return [];
  }

  const rows = await db
    .select({
      chat: schema.conversation.title,
      createdAt: table.createdAt,
      id: table.id,
      kind: table.kind,
      name: table.name,
      size: table.size,
    })
    .from(table)
    .leftJoin(
      schema.conversation,
      eq(schema.conversation.id, table.conversationId)
    )
    .where(
      and(
        eq(table.ownerId, ownerId),
        isNull(schema.conversation.deletedAt),
        kind === undefined ? undefined : eq(table.kind, kind),
        ...(search ?? '')
          .split(/[^\p{L}\p{N}]+/u)
          .filter(Boolean)
          .map((term) => contains(table.name, term))
      )
    )
    .orderBy(desc(table.createdAt), desc(table.id))
    .limit(SEARCH_LIMIT);

  return rows.map((row) => ({
    ...row,
    chat: row.chat ?? null,
    createdAt: row.createdAt.toISOString(),
  }));
}
