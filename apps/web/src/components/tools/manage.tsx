import { conversationTitle } from '@/lib/data/conversations';
import { shortDate } from '@/lib/format';
import type { ToolDetails } from '@lab/server/schemas';
import { ArchiveRestore, Pencil, Pin, Trash2 } from 'lucide-react';

import { declined, text } from './format';
import { PreviewList } from './previews';
import type { ToolRenderers, TypedView } from './types';

type ChatView = TypedView<'chat_delete' | 'chat_pin' | 'chat_rename'>;

type TrashEntry = ToolDetails<'trash_restore'>['item'];

function chatPreview(meta: string, linked: boolean) {
  return ({ details }: ChatView) => {
    if (!details) {
      return undefined;
    }

    const { id, title } = details.chat;

    return (
      <PreviewList
        items={[
          {
            chatId: linked ? id : undefined,
            key: String(id),
            label: conversationTitle(text(title)),
            meta,
          },
        ]}
      />
    );
  };
}

function trashItem({ deletedAt, id, kind, title }: TrashEntry) {
  const deleted = shortDate(deletedAt);

  return kind === 'project'
    ? {
        key: `${kind}-${id}`,
        label: text(title) ?? 'Untitled project',
        meta: `Project · ${deleted}`,
      }
    : {
        key: `${kind}-${id}`,
        label: conversationTitle(text(title)),
        meta: `Chat · ${deleted}`,
      };
}

function itemPreview({ details }: TypedView<'trash_purge' | 'trash_restore'>) {
  return details?.item ? (
    <PreviewList items={[trashItem(details.item)]} />
  ) : undefined;
}

export const manageRenderers = {
  chat_delete: {
    icon: Trash2,
    preview: chatPreview('In Trash', false),
    title: ({ active }) =>
      active ? 'Deleting a chat' : 'Moved a chat to Trash',
  },
  chat_pin: {
    icon: Pin,
    preview: (view) =>
      chatPreview(
        view.details?.chat.pinned === false ? 'Unpinned' : 'Pinned',
        true
      )(view),
    title: ({ active, args, details }) => {
      if (active) {
        return args.pinned === false ? 'Unpinning a chat' : 'Pinning a chat';
      }

      return details?.chat.pinned === false
        ? 'Unpinned a chat'
        : 'Pinned a chat';
    },
  },
  chat_rename: {
    icon: Pencil,
    preview: chatPreview('Renamed', true),
    title: ({ active }) => (active ? 'Renaming a chat' : 'Renamed a chat'),
  },
  trash_list: {
    icon: Trash2,
    preview: ({ details }) =>
      details && <PreviewList items={details.items.map(trashItem)} />,
    title: ({ active }) =>
      active ? 'Checking the Trash' : 'Checked the Trash',
  },
  trash_purge: {
    icon: Trash2,
    preview: itemPreview,
    title: declined(
      ({ active }) => (active ? 'Deleting forever' : 'Deleted forever'),
      'Didn’t delete forever'
    ),
  },
  trash_restore: {
    icon: ArchiveRestore,
    preview: itemPreview,
    title: ({ active }) =>
      active ? 'Restoring from Trash' : 'Restored from Trash',
  },
} satisfies Partial<ToolRenderers>;
