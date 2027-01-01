import { defineExtension } from '@earendil-works/pi-durable';
import {
  int,
  obj,
  oneOf,
  opt,
  str,
  failure,
  readTool,
  listing,
  page,
  text,
} from '@lab/harness';
import { assertNever } from '@lab/protocol/assert';
import { type LibraryEntry, libraryKinds } from '@lab/protocol/details';
import { FILE_READ_LENGTH, SEARCH_LENGTH } from '@lab/protocol/lengths';

import { requireOwner } from '../core/records';
import { listLibrary, readLibrary } from './service';

const SEARCH_LIMIT = 20;

function line({ chat, createdAt, id, kind, name, size }: LibraryEntry) {
  return `[${id}] ${name} (${kind}, ${size} bytes, ${createdAt.slice(0, 10)}${chat ? `, from "${chat}"` : ''})`;
}

const search = readTool({
  name: 'library_search',
  parameters: obj({
    kind: opt(oneOf(libraryKinds)),
    query: opt(
      str({
        description: 'Words to match in file names.',
        maxLength: SEARCH_LENGTH,
      })
    ),
  }),
  execute: async ({ kind, query }, api) => {
    const ownerId = await requireOwner(api.conversationId);

    const { items, next } = await listLibrary(ownerId, {
      kind,
      limit: SEARCH_LIMIT,
      search: query?.trim() || undefined,
    });

    const entries = items.map((item) => ({
      chat: item.conversation.title,
      createdAt: item.createdAt,
      id: item.id,
      kind: item.kind,
      name: item.name,
      size: item.size,
    }));

    return {
      details: { count: entries.length, entries },
      output: listing(entries, {
        empty: 'No matching files.',
        line,
        note:
          next !== null
            ? `Only the newest ${SEARCH_LIMIT} are listed. Use a more specific query to find older ones.`
            : undefined,
      }),
    };
  },
});

const read = readTool({
  name: 'library_read',
  parameters: obj({
    id: int({ minimum: 1 }),
    length: opt(int({ maximum: FILE_READ_LENGTH, minimum: 1 })),
    offset: opt(int({ minimum: 0 })),
  }),
  execute: async ({ id, length, offset }, api) => {
    const content = await readLibrary(api.conversationId, id);

    if (!content) {
      return failure(`No library item has the id ${id}.`);
    }

    switch (content.kind) {
      case 'binary':
        return {
          details: { id, name: content.name },
          output: text(
            `${content.name} is a binary file of ${content.size} bytes. Copy it to the computer with sandbox_upload to look inside.`
          ),
        };
      case 'file': {
        const shown = page(
          content.text,
          offset ?? 0,
          length ?? FILE_READ_LENGTH,
          {
            ending: 'file',
            next: (end) => `Call library_read with offset ${end} to continue.`,
          }
        );

        return {
          details: {
            id,
            name: content.name,
            ...shown.details,
          },
          output: text(`${content.name}\n\n${shown.text}`),
        };
      }
      case 'image':
        return {
          details: { id, name: content.name },
          output: [
            ...text(content.name),
            {
              data: content.data,
              mimeType: content.mimeType,
              type: 'image' as const,
            },
          ],
        };
      default:
        return assertNever(content);
    }
  },
});

export const library = defineExtension({
  name: 'lab.library',
  tools: [search, read],
});
