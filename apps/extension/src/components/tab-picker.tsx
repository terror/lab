import type { OpenTab } from '@/lib/tabs';
import { ATTACHMENT_LIMIT } from '@lab/protocol/lengths';
import { useState } from 'react';

import { Button } from './ui/button';

function addLabel(count: number) {
  if (count === 0) {
    return 'Add tabs';
  }

  return count === 1 ? 'Add 1 tab' : `Add ${count} tabs`;
}

export function TabPicker({
  onAdd,
  onClose,
  tabs,
}: {
  onAdd: (tabs: OpenTab[]) => void;
  onClose: () => void;
  tabs: readonly OpenTab[];
}) {
  const [chosen, setChosen] = useState<readonly number[]>([]);

  if (tabs.length === 0) {
    return (
      <div className='flex items-center gap-2 py-2 pr-2 pl-4.5'>
        <p className='flex-1 text-sm text-muted-foreground'>
          No websites are open in this window.
        </p>
        <Button onClick={onClose} variant='ghost'>
          Close
        </Button>
      </div>
    );
  }

  const full = chosen.length >= ATTACHMENT_LIMIT;

  return (
    <form
      aria-label='Open tabs'
      className='border-b px-2 pt-1 pb-2'
      onSubmit={(event) => {
        event.preventDefault();
        onAdd(tabs.filter(({ id }) => chosen.includes(id)));
      }}
    >
      <ul className='max-h-72 overflow-y-auto'>
        {tabs.map(({ id, title, url }) => {
          const checked = chosen.includes(id);

          return (
            <li key={id}>
              <label className='flex h-9 items-center gap-2.5 rounded-control px-2.5 text-sm hover:bg-muted has-disabled:opacity-50'>
                <input
                  checked={checked}
                  className='size-4 shrink-0 accent-primary'
                  disabled={full && !checked}
                  onChange={() =>
                    setChosen(
                      checked
                        ? chosen.filter((other) => other !== id)
                        : [...chosen, id]
                    )
                  }
                  type='checkbox'
                />
                <span className='min-w-0 flex-1 truncate'>{title}</span>
                <span className='max-w-28 shrink-0 truncate text-muted-foreground'>
                  {new URL(url).hostname.replace(/^www\./, '')}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <div className='mt-2 flex items-center justify-end gap-2'>
        {full && (
          <p className='flex-1 pl-2.5 text-sm text-muted-foreground'>
            {`Up to ${ATTACHMENT_LIMIT} at a time.`}
          </p>
        )}
        <Button onClick={onClose} variant='ghost'>
          Cancel
        </Button>
        <Button disabled={chosen.length === 0} type='submit'>
          {addLabel(chosen.length)}
        </Button>
      </div>
    </form>
  );
}
