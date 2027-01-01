import { TranscriptNote } from '@/components/chat/transcript-note';
import { TEMPORARY_HOURS } from '@lab/protocol/lengths';
import { MessageCircleDashed } from 'lucide-react';

export function TemporaryNote() {
  return (
    <TranscriptNote>
      <span className='flex min-w-0 items-center gap-1.5'>
        <MessageCircleDashed aria-hidden='true' className='size-3.5 shrink-0' />
        Deleted {TEMPORARY_HOURS} hours after the last message
      </span>
    </TranscriptNote>
  );
}
