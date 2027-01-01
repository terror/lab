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
import { listPreview } from './previews';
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

    return listPreview([
      {
        chatId: linked ? id : undefined,
        key: String(id),
        label: conversationTitle(text(title)),
        meta,
      },
    ]);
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
  return listPreview(details && [trashItem(details.item)]);
}

export const manageRenderers = {
  chat_delete: {
    icon: Trash2,
    preview: chatPreview('In Trash', false),
    title: { done: 'Moved a chat to Trash', running: 'Deleting a chat' },
    work: 'thinking',
  },
  chat_fork: {
    icon: GitFork,
    preview: chatPreview('Forked', true),
    title: { done: 'Forked a chat', running: 'Forking a chat' },
    work: 'thinking',
  },
  chat_pin: {
    icon: Pin,
    preview: (view) =>
      chatPreview(
        view.details?.chat.pinned === false ? 'Unpinned' : 'Pinned',
        true
      )(view),
    title: {
      done: ({ details }) =>
        details?.chat.pinned === false ? 'Unpinned a chat' : 'Pinned a chat',
      running: ({ args }) =>
        args.pinned === false ? 'Unpinning a chat' : 'Pinning a chat',
    },
    work: 'thinking',
  },
  chat_rename: {
    icon: Pencil,
    preview: chatPreview('Renamed', true),
    title: { done: 'Renamed a chat', running: 'Renaming a chat' },
    work: 'thinking',
  },
  chat_share: {
    icon: UserPlus,
    preview: ({ details }) =>
      listPreview(
        details && [
          {
            chatId: details.chat.id,
            key: String(details.chat.id),
            label: conversationTitle(text(details.chat.title)),
            meta:
              details.people.length > 0
                ? `Shared with ${names.format(details.people)}`
                : 'Nobody else is in it',
          },
        ]
      ),
    title: {
      done: ({ args }) =>
        args.shared === false ? 'Removed people from a chat' : 'Shared a chat',
      running: ({ args }) =>
        args.shared === false
          ? 'Removing people from a chat'
          : 'Sharing a chat',
    },
    work: 'thinking',
  },
  trash_empty: {
    icon: Trash2,
    preview: ({ details }) => listPreview(details?.items.map(trashItem)),
    title: { done: 'Emptied the Trash', running: 'Emptying the Trash' },
    work: 'thinking',
  },
  trash_list: {
    icon: Trash2,
    preview: ({ details }) => listPreview(details?.items.map(trashItem)),
    title: { done: 'Checked the Trash', running: 'Checking the Trash' },
    work: 'thinking',
  },
  trash_purge: {
    icon: Trash2,
    preview: itemPreview,
    title: { done: 'Deleted forever', running: 'Deleting forever' },
    work: 'thinking',
  },
  trash_restore: {
    icon: ArchiveRestore,
    preview: itemPreview,
    title: { done: 'Restored from Trash', running: 'Restoring from Trash' },
    work: 'thinking',
  },
} satisfies Partial<ToolRenderers>;
