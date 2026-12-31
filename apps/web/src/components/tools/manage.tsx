import { trashKinds } from '@/lib/data/trash';
import { shortDate } from '@/lib/format';
import { conversationTitle } from '@lab/protocol/chats';
import type { ToolDetails } from '@lab/protocol/details';
import {
  ArchiveRestore,
  GitFork,
  Pencil,
  Pin,
  Trash2,
  UserPlus,
} from 'lucide-react';

import { text } from './format';
import { PreviewList } from './previews';
import type { ToolRenderers, TypedView } from './types';

const names = new Intl.ListFormat('en-US');

type ChatView = TypedView<
  'chat_delete' | 'chat_fork' | 'chat_pin' | 'chat_rename'
>;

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
  const { label, name } = trashKinds[kind];

  return {
    key: `${kind}-${id}`,
    label: name(text(title)),
    meta: `${label} · ${shortDate(deletedAt)}`,
  };
}

function itemPreview({ details }: TypedView<'trash_purge' | 'trash_restore'>) {
  return details && <PreviewList items={[trashItem(details.item)]} />;
}

export const manageRenderers = {
  chat_delete: {
    icon: Trash2,
    preview: chatPreview('In Trash', false),
    title: ({ active }) =>
      active ? 'Deleting a chat' : 'Moved a chat to Trash',
    work: 'thinking',
  },
  chat_fork: {
    icon: GitFork,
    preview: chatPreview('Forked', true),
    title: ({ active }) => (active ? 'Forking a chat' : 'Forked a chat'),
    work: 'thinking',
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
    work: 'thinking',
  },
  chat_rename: {
    icon: Pencil,
    preview: chatPreview('Renamed', true),
    title: ({ active }) => (active ? 'Renaming a chat' : 'Renamed a chat'),
    work: 'thinking',
  },
  chat_share: {
    icon: UserPlus,
    preview: ({ details }) =>
      details && (
        <PreviewList
          items={[
            {
              chatId: details.chat.id,
              key: String(details.chat.id),
              label: conversationTitle(text(details.chat.title)),
              meta:
                details.people.length > 0
                  ? `Shared with ${names.format(details.people)}`
                  : 'Nobody else is in it',
            },
          ]}
        />
      ),
    title: ({ active, args }) => {
      if (args.shared === false) {
        return active
          ? 'Removing people from a chat'
          : 'Removed people from a chat';
      }

      return active ? 'Sharing a chat' : 'Shared a chat';
    },
    work: 'thinking',
  },
  trash_empty: {
    icon: Trash2,
    preview: ({ details }) =>
      details && <PreviewList items={details.items.map(trashItem)} />,
    title: ({ active }) =>
      active ? 'Emptying the Trash' : 'Emptied the Trash',
    work: 'thinking',
  },
  trash_list: {
    icon: Trash2,
    preview: ({ details }) =>
      details && <PreviewList items={details.items.map(trashItem)} />,
    title: ({ active }) =>
      active ? 'Checking the Trash' : 'Checked the Trash',
    work: 'thinking',
  },
  trash_purge: {
    icon: Trash2,
    preview: itemPreview,
    title: ({ active }) => (active ? 'Deleting forever' : 'Deleted forever'),
    work: 'thinking',
  },
  trash_restore: {
    icon: ArchiveRestore,
    preview: itemPreview,
    title: ({ active }) =>
      active ? 'Restoring from Trash' : 'Restored from Trash',
    work: 'thinking',
  },
} satisfies Partial<ToolRenderers>;
