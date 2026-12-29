import { TranscriptNote } from '@/components/chat/transcript-note';
import type { useTranscript } from '@/components/chat/transcript-state';
import { rowAt } from '@/lib/chat/transcript';
import type { Origin } from '@/lib/data/branches';
import { conversationTitle } from '@lab/protocol/chats';
import { Link } from '@tanstack/react-router';
import { GitFork, MessageSquare } from 'lucide-react';

const kinds = {
  fork: { Icon: GitFork, label: 'Forked from' },
  side: { Icon: MessageSquare, label: 'Side chat of' },
};

function OriginNote({ origin: { after, chat, kind } }: { origin: Origin }) {
  const { Icon, label } = kinds[kind];

  return (
    <TranscriptNote>
      <span className='flex min-w-0 items-center gap-1.5'>
        <Icon aria-hidden='true' className='size-3.5 shrink-0' />
        <span className='truncate'>
          {label}{' '}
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

export function originNote(
  origin: Origin | null | undefined,
  keyed: ReturnType<typeof useTranscript>['keyed']
) {
  if (!origin) {
    return undefined;
  }

  const content = <OriginNote origin={origin} />;

  if (origin.kind === 'side') {
    return keyed[0]?.row.kind === 'earlier' ? undefined : { content };
  }

  const fork = rowAt(keyed, origin.after ?? 0);

  return fork && { after: fork.key, content };
}
