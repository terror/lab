import { useAdding } from '@/lib/adding';
import type { PanelFiles } from '@lab/protocol/extension';
import { FilePlus, SquareArrowOutUpRight } from 'lucide-react';
import { browser } from 'wxt/browser';

import { Button } from './ui/button';

export function Bar({
  address,
  onAdd,
}: {
  address: string;
  onAdd: ((added: PanelFiles) => void) | undefined;
}) {
  const { addPage, problem, reading } = useAdding(address, onAdd);

  return (
    <header>
      <div className='flex items-center justify-between px-2 pt-2'>
        <Button disabled={!onAdd || reading} onClick={addPage} variant='quiet'>
          <FilePlus aria-hidden='true' />
          {reading ? 'Reading…' : 'Add this page'}
        </Button>
        <Button
          aria-label='Open in a tab'
          onClick={() => void browser.tabs.create({ url: address })}
          size='icon'
          title='Open in a tab'
          variant='quiet'
        >
          <SquareArrowOutUpRight aria-hidden='true' />
        </Button>
      </div>
      {problem && (
        <div className='flex items-center gap-2 py-2 pr-2 pl-4.5'>
          <p className='flex-1 text-sm text-destructive' role='alert'>
            {problem.text}
          </p>
          {problem.allow && <Button onClick={problem.allow}>Allow</Button>}
        </div>
      )}
    </header>
  );
}
