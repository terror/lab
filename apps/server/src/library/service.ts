import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { assertNever } from '@lab/protocol/assert';
import type { LibraryEntry } from '@lab/protocol/details';
import { and, desc, eq, isNull } from 'drizzle-orm';

import { db } from '../core/db';
import { chatOf, contains, isShared } from '../core/records';
import { words } from '../core/text';
import { lineage, shownIn, within } from '../transcript/lineage';

const table = schema.libraryItem;

export function extractedName(name: string) {
  return /\.(docx|pdf|xlsx)$/i.test(name) ? `${name}.txt` : name;
}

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
        shared ? within(await lineage(chat.id), table) : undefined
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

export async function chatImages(
  conversationId: ConversationId,
  limit: number
) {
  return db
    .select({ id: table.id, name: table.name })
    .from(table)
    .where(
      and(within(await lineage(conversationId), table), eq(table.kind, 'image'))
    )
    .orderBy(desc(table.createdAt), desc(table.id))
    .limit(limit);
}

export async function searchLibrary(
  ownerId: string,
  {
    kind,
    limit,
    search,
  }: { kind?: LibraryEntry['kind']; limit: number; search?: string }
): Promise<LibraryEntry[]> {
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
    .innerJoin(
      schema.conversation,
      eq(schema.conversation.id, shownIn(ownerId, table))
    )
    .where(
      and(
        eq(table.ownerId, ownerId),
        isNull(schema.conversation.deletedAt),
        kind === undefined ? undefined : eq(table.kind, kind),
        ...(search === undefined ? [] : words(search)).map((word) =>
          contains(table.name, word)
        )
      )
    )
    .orderBy(desc(table.createdAt), desc(table.id))
    .limit(limit);

  return rows.map((row) => ({
    ...row,
    createdAt: row.createdAt.toISOString(),
  }));
}
