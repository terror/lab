import { conversationTitle } from '@/lib/data/conversations';
import { plural, shortDate } from '@/lib/format';
import { MessageSquareText, MessagesSquare } from 'lucide-react';

import { counted, quoted, readRange, text, times } from './format';
import { PreviewList, PreviewPassage } from './previews';
import type { ToolRenderers } from './types';

export const chatRenderers = {
  chat_read: {
    icon: MessageSquareText,
    preview: ({ details }) => {
      const passage = text(details?.passage);

      return passage ? <PreviewPassage>{passage}</PreviewPassage> : undefined;
    },
    summary: ({ details }) => readRange(details),
    tally: (chats) => `read ${plural(chats, 'chat')}`,
    title: ({ active, details }) => {
      const title = text(details?.title);

      if (active) {
        return 'Reading a chat';
      }

      return title ? `Read “${title}”` : 'Read a chat';
    },
    yields: 'source',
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
    tally: times('searched your chats'),
    title: ({ active, args }) =>
      `${active ? 'Searching' : 'Searched'} your chats${quoted(args.query)}`,
  },
} satisfies Partial<ToolRenderers>;
