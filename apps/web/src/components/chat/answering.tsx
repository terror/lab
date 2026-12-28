import type { Asker } from '@/components/chat/voices';
import { LabMark } from '@/components/shared/lab-mark';
import { cn } from '@/lib/utils';

export function Answering({ asker }: { asker: Asker }) {
  const { label, name, tone } =
    asker === 'me' ? { label: 'you', name: 'you', tone: undefined } : asker;

  return (
    <p className='flex items-center gap-2 text-sm text-muted-foreground'>
      <LabMark className='size-4.5' />
      <span className='min-w-0 truncate'>
        <span className='font-medium text-foreground'>Lab</span> answering{' '}
        <span className={cn('font-medium', tone?.ink)}>{label ?? name}</span>
      </span>
    </p>
  );
}
