import { SquareArrowOutUpRight } from 'lucide-react';
import { browser } from 'wxt/browser';

import { Button } from './ui/button';

export function Bar({ address }: { address: string }) {
  return (
    <header className='flex justify-end px-2 pt-2'>
      <Button
        aria-label='Open in a tab'
        onClick={() => void browser.tabs.create({ url: address })}
        size='icon'
        title='Open in a tab'
        variant='quiet'
      >
        <SquareArrowOutUpRight aria-hidden='true' />
      </Button>
    </header>
  );
}
