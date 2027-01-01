import { useReadsPages } from '@/lib/access';
import { readOpenPage } from '@/lib/page';
import type { PanelFiles } from '@lab/protocol/extension';
import { FilePlus, SquareArrowOutUpRight } from 'lucide-react';
import { useState, useTransition } from 'react';
import { browser } from 'wxt/browser';

import { Button } from './ui/button';

export function Bar({
  address,
  onAdd,
}: {
  address: string;
  onAdd: ((added: PanelFiles) => void) | undefined;
}) {
  const allowed = useReadsPages();

  const [problem, setProblem] = useState<{ address: string; text: string }>();
  const [reading, startReading] = useTransition();

  const add = () => {
    const page = readOpenPage(allowed);

    startReading(async () => {
      try {
        onAdd?.(await page);
        setProblem(undefined);
      } catch (error) {
        setProblem({
          address,
          text: error instanceof Error ? error.message : String(error),
        });
      }
    });
  };

  return (
    <header>
      <div className='flex items-center justify-between px-2 pt-2'>
        <Button disabled={!onAdd || reading} onClick={add} variant='quiet'>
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
      {problem?.address === address && (
        <p className='px-4.5 py-2 text-sm text-destructive' role='alert'>
          {problem.text}
        </p>
      )}
    </header>
  );
}
