import { shortDate } from '@/lib/format';
import { conversationTitle } from '@lab/protocol/chats';
import { MessageSquareText, MessagesSquare } from 'lucide-react';

import { counted, namedTitle, quoted, readRange, text } from './format';
import { PreviewList, passagePreview } from './previews';
import type { ToolRenderers, TypedView } from './types';

const chatTitle = namedTitle(
  ({ details }: TypedView<'chat_read'>) => details?.title ?? undefined,
  { unnamed: 'a chat' }
);

export const chatRenderers = {
  chat_read: {
    icon: MessageSquareText,
    preview: passagePreview,
    summary: ({ details }) => readRange(details),
    title: chatTitle('Reading a chat', 'Read'),
    work: 'searching',
  },
  chat_search: {
    icon: MessagesSquare,
    preview: ({ details }) => {
      const matches = details?.matches ?? [];

      if (matches.length === 0) {
        return undefined;
      }

      return (
        <PreviewList
          items={matches.map(({ id, title, updatedAt }) => ({
            chatId: id,
            key: String(id),
            label: conversationTitle(title),
            meta: shortDate(updatedAt),
          }))}
        />
      );
    },
    summary: ({ details }) => counted(details?.count, 'chat'),
    title: ({ active, args }) => {
      if (!active && !text(args.query)) {
        return 'Looked through your chats';
      }

      if (!text(args.query)) {
        return 'Looking through your chats';
      }

      return `${active ? 'Searching' : 'Searched'} your chats${quoted(args.query)}`;
    },
    work: 'searching',
  },
} satisfies Partial<ToolRenderers>;
