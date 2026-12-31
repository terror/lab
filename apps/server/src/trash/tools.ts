import { defineExtension } from '@earendil-works/pi-durable';
import {
  failure,
  requestApproval,
  text,
  obj,
  once,
  waitingTool,
  whenApproved,
} from '@lab/harness';
import { conversationTitle } from '@lab/protocol/chats';
import { type TrashEntry, type TrashKind } from '@lab/protocol/details';

import { agentTool } from '../actions/agent-tool';
import { requireOwner } from '../core/records';
import { requireTrashed, trashList, trashPurge, trashRestore } from './actions';
import { listTrash, purgeAll } from './service';

const names = new Intl.ListFormat('en');

const purges: Record<TrashKind, string> = {
  conversation: 'The chat will be permanently deleted.',
  project:
    'The project and its chats, files, and memories will be permanently deleted.',
};

const purging = agentTool(trashPurge, {
  before: async ({ ownerId }, input) => {
    const item = await requireTrashed(ownerId, input);

    return {
      approval: {
        request: {
          action: `Delete “${conversationTitle(item.title)}” forever`,
          summary: [purges[item.kind]],
        },
        when: 'always',
      },
      done: { item },
    };
  },
  declined: 'The user declined to delete it.',
});

const restoring = agentTool(trashRestore, {
  before: async ({ ownerId }, input) => ({
    done: { item: await requireTrashed(ownerId, input) },
  }),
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
  tools: [trashEmpty, agentTool(trashList), purging, restoring],
});
