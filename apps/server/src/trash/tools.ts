import { defineExtension } from '@earendil-works/pi-durable';
import {
  failure,
  labTool,
  readTool,
  listing,
  requestApproval,
  text,
  int,
  obj,
  once,
  oneOf,
  waitingTool,
  whenApproved,
} from '@lab/harness';
import { conversationTitle } from '@lab/protocol/chats';
import {
  APPROVED,
  type Approval,
  type TrashEntry,
  type TrashKind,
  trashKinds,
} from '@lab/protocol/details';

import { requireOwner } from '../core/records';
import { dayFormat, userTimezone } from '../core/timezone';
import {
  listTrash,
  purgeAll,
  purgeFromTrash,
  restoreFromTrash,
} from './service';

const kind = oneOf(trashKinds, {
  description: 'Whether the item is a chat or a project.',
});

const trashId = int({ description: 'The id from trash_list.', minimum: 1 });

const names = new Intl.ListFormat('en');

type Purged = { approval: Approval; item: TrashEntry };

const purges: Record<TrashKind, string> = {
  conversation: 'The chat will be permanently deleted.',
  project:
    'The project and its chats, files, and memories will be permanently deleted.',
};

function purgedResult(purged: Purged) {
  return {
    details: purged,
    output: text(`Permanently deleted ${purged.item.kind} ${purged.item.id}.`),
  };
}

const trashList = readTool({
  name: 'trash_list',
  parameters: obj({}),
  execute: async (_args, api, context) => {
    const items = await listTrash(await requireOwner(api.conversationId));

    const day = dayFormat(await userTimezone(api.conversationId, api, context));

    return {
      details: { count: items.length, items },
      output: listing(items, {
        empty: 'The Trash is empty.',
        line: (item) =>
          `[${item.kind} ${item.id}] ${conversationTitle(item.title)} (deleted ${day.format(new Date(item.deletedAt))})`,
      }),
    };
  },
});

const trashRestore = labTool({
  name: 'trash_restore',
  callers: ['model', 'tools'],
  parameters: obj({ id: trashId, kind }),
  execute: async (args, api) => {
    const ownerId = await requireOwner(api.conversationId);

    const item = (await listTrash(ownerId)).find(
      (entry) => entry.kind === args.kind && entry.id === args.id
    );

    return item && (await restoreFromTrash(args.kind, ownerId, args.id))
      ? {
          details: { item },
          output: text(`Restored ${args.kind} ${args.id}.`),
        }
      : failure('Nothing in the Trash has that id.');
  },
});

const trashPurge = waitingTool({
  name: 'trash_purge',
  parameters: obj({ id: trashId, kind }),
  execute: async (args, api, context) => {
    const purged = await api.memo<Purged>('purged', context);

    if (purged) {
      return purgedResult(purged);
    }

    const ownerId = await requireOwner(api.conversationId);

    const item = (await listTrash(ownerId)).find(
      (entry) => entry.kind === args.kind && entry.id === args.id
    );

    if (!item) {
      return failure('Nothing in the Trash has that id.');
    }

    const approval = await requestApproval(api, context, {
      action: `Delete “${conversationTitle(item.title)}” forever`,
      summary: [purges[args.kind]],
    });

    if (approval.decision !== APPROVED) {
      return {
        details: { approval, item },
        output: text('The user declined to delete it.'),
      };
    }

    const purge = await purgeFromTrash(args.kind, ownerId, args.id);

    if (purge.status !== 'purged') {
      return failure('Nothing in the Trash has that id.');
    }

    return purgedResult(
      await api.memo<Purged>('purged', { approval, item }, context)
    );
  },
});

const NAMED_ITEMS = 10;

function itemNames(items: readonly TrashEntry[]) {
  const named = items
    .slice(0, NAMED_ITEMS)
    .map(({ title }) => `“${conversationTitle(title)}”`);

  const rest = items.length - named.length;

  return names.format(rest > 0 ? [...named, `${rest} more`] : named);
}

const trashEmpty = waitingTool({
  name: 'trash_empty',
  parameters: obj({}),
  execute: async (_args, api, context) => {
    const ownerId = await requireOwner(api.conversationId);

    const items = await once(api, 'items', context, () => listTrash(ownerId));

    if (items.length === 0) {
      return failure('The Trash is already empty.');
    }

    const inside = items.some((item) => item.kind === 'project')
      ? ', with everything in the deleted projects'
      : '';

    return whenApproved(
      requestApproval(api, context, {
        action: 'Empty the Trash',
        summary: [
          itemNames(items),
          `${items.length} ${items.length === 1 ? 'item' : 'items'} will be permanently deleted${inside}. Any apps they made stay in your Library.`,
        ],
      }),
      'The user declined to empty the Trash.',
      async () => {
        const { failed, kept } = await purgeAll(ownerId, items);

        const deleted = items.filter(
          (item) => !failed.includes(item) && !kept.includes(item)
        );

        const left = [
          failed.length > 0 &&
            `Couldn’t delete ${itemNames(failed)}, still in the Trash.`,
          kept.length > 0 &&
            `Left ${itemNames(kept)} alone, no longer in the Trash.`,
        ].filter((note) => note !== false);

        if (deleted.length === 0) {
          return failure(['Nothing was deleted.', ...left].join(' '));
        }

        return {
          details: { items: deleted },
          output: text(
            [`Permanently deleted ${itemNames(deleted)}.`, ...left].join(' ')
          ),
        };
      }
    );
  },
});

export const trash = defineExtension({
  name: 'lab.trash',
  tools: [trashEmpty, trashList, trashPurge, trashRestore],
});
