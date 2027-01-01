import { useLocation } from '@tanstack/react-router';
import { Plus } from 'lucide-react';

import { anchorOf } from './blocks';
import { Markdown } from './prose';

export function Fold({
  name,
  open = false,
  source,
}: {
  name: string;
  open?: boolean;
  source: string;
}) {
  const id = anchorOf(name);
  const linked = useLocation({ select: ({ hash }) => hash === id });

  return (
    <details
      className='group border-t [&:not(:has(+details))]:border-b'
      open={open || linked}
    >
      <summary
        className='flex min-h-13 scroll-mt-24 list-none items-center justify-between gap-4 py-2.5 font-medium [&::-webkit-details-marker]:hidden'
        id={id}
      >
        {name}
        <Plus
          aria-hidden='true'
          className='size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-45'
        />
      </summary>
      <div className='pb-5'>
        <Markdown>{source}</Markdown>
      </div>
    </details>
  );
}
