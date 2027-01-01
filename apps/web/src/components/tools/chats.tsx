import { shortDate } from '@/lib/format';
import { conversationTitle } from '@lab/protocol/chats';
import { MessageSquareText, MessagesSquare } from 'lucide-react';

import { counted, namedTitle, quoted, readRange, text } from './format';
import { listPreview, passagePreview } from './previews';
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
    preview: ({ details }) =>
      listPreview(
        details?.matches.map(({ id, title, updatedAt }) => ({
          chatId: id,
          key: String(id),
          label: conversationTitle(title),
          meta: shortDate(updatedAt),
        }))
      ),
    summary: ({ details }) => counted(details?.count, 'chat'),
    title: {
      done: ({ args }) =>
        text(args.query)
          ? `Searched your chats${quoted(args.query)}`
          : 'Looked through your chats',
      running: ({ args }) =>
        text(args.query)
          ? `Searching your chats${quoted(args.query)}`
          : 'Looking through your chats',
    },
    work: 'searching',
  },
} satisfies Partial<ToolRenderers>;
