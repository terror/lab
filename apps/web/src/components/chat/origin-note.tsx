import { TranscriptNote } from '@/components/chat/transcript-note';
import type { Origin } from '@/lib/data/branches';
import { conversationTitle } from '@lab/protocol/chats';
import { Link } from '@tanstack/react-router';
import { GitFork } from 'lucide-react';

export function OriginNote({ origin: { after, chat } }: { origin: Origin }) {
  return (
    <TranscriptNote>
      <span className='flex min-w-0 items-center gap-1.5'>
        <GitFork aria-hidden='true' className='size-3.5 shrink-0' />
        <span className='truncate'>
          Forked from{' '}
          {chat ? (
            <Link
              className='text-foreground underline-offset-4 hover:underline'
              params={{ id: chat.id }}
              search={{ at: after ?? undefined }}
              to='/c/$id'
            >
              {conversationTitle(chat.title)}
            </Link>
          ) : (
            'a deleted chat'
          )}
        </span>
      </span>
    </TranscriptNote>
  );
}
