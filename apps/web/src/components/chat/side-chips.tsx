import { Button } from '@/components/ui/button';
import type { Side } from '@/lib/data/branches';
import { ChevronRight, MessageSquare } from 'lucide-react';
import { createContext, useContext } from 'react';

export const OpenSide = createContext<
  { open: (id: number) => void; shown: number | undefined } | undefined
>(undefined);

export function SideChips({ sides }: { sides: readonly Side[] }) {
  const opener = useContext(OpenSide);

  if (!opener) {
    return null;
  }

  return (
    <ul aria-label='Side chats' className='flex flex-wrap gap-2'>
      {sides.map(({ id, title }) => (
        <li key={id} className='max-w-full min-w-0'>
          <Button
            aria-expanded={opener.shown === id}
            className='max-w-full rounded-full'
            onClick={() => opener.open(id)}
            size='sm'
            variant='outline'
          >
            <MessageSquare aria-hidden='true' />
            <span className='truncate'>{title ?? 'Side chat'}</span>
            <ChevronRight aria-hidden='true' />
          </Button>
        </li>
      ))}
    </ul>
  );
}
