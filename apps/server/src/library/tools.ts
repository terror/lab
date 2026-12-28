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
import { SEARCH_LENGTH } from '@lab/protocol/lengths';

import { requireOwner } from '../core/records';
import { readLibrary, searchLibrary } from './service';

const READ_LENGTH = 100_000;

const SEARCH_LIMIT = 20;

function line({ chat, createdAt, id, kind, name, size }: LibraryEntry) {
  return `[${id}] ${name} (${kind}, ${size} bytes, ${createdAt.slice(0, 10)}${chat ? `, from "${chat}"` : ''})`;
}

const search = readTool({
  name: 'library_search',
  description:
    'Search the images and files the user has attached in any chat. Returns ids to pass to library_read.',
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
    const found = await searchLibrary(await requireOwner(api.conversationId), {
      kind,
      limit: SEARCH_LIMIT + 1,
      search: query?.trim() || undefined,
    });

    const entries = found.slice(0, SEARCH_LIMIT);

    return {
      details: { count: entries.length, entries },
      output: listing(entries, {
        empty: 'No matching files.',
        line,
        note:
          found.length > SEARCH_LIMIT
            ? `Only the newest ${SEARCH_LIMIT} are listed. Use a more specific query to find older ones.`
            : undefined,
      }),
    };
  },
});

const read = readTool({
  name: 'library_read',
  description: `Read a file or image from the user's library by id. Text is returned ${READ_LENGTH} characters at a time; pass offset to read further into long files such as PDFs.`,
  parameters: obj({
    id: int({ minimum: 1 }),
    length: opt(int({ maximum: READ_LENGTH, minimum: 1 })),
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
        const shown = page(content.text, offset ?? 0, length ?? READ_LENGTH, {
          ending: 'file',
          next: (end) => `Call library_read with offset ${end} to continue.`,
        });

        return {
          details: {
            end: shown.end,
            id,
            name: content.name,
            passage: shown.passage,
            start: shown.start,
            total: shown.total,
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
