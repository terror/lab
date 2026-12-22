import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { useState } from 'react';
import { expect, waitFor } from 'storybook/test';

import preview from '../../../.storybook/preview';
import { themes } from '../../../.storybook/themes';
import { MarginNote } from './margin-note';

async function settled({ canvasElement }: { canvasElement: HTMLElement }) {
  await waitFor(async () => {
    for (const note of canvasElement.querySelectorAll(
      '[data-slot=margin-note] p'
    )) {
      await expect(getComputedStyle(note).opacity).toBe('1');
    }
  });
}

const meta = preview.meta({
  component: MarginNote,
  decorators: [themes],
  tags: ['autodocs'],
  title: 'Components/Lab at work/Margin note',
});

export const Shown = meta.story({
  play: settled,
  render: () => (
    <MarginNote className='w-80 max-w-full'>
      I’ll tick these off as I go.
    </MarginNote>
  ),
});

export const WithKeys = meta.story({
  play: settled,
  render: () => (
    <MarginNote className='w-80 max-w-full'>
      Type <Kbd>/compact</Kbd> to tidy the older turns.
    </MarginNote>
  ),
});

function Toggle() {
  const [shown, setShown] = useState(true);

  return (
    <div className='flex w-80 max-w-full flex-col items-start gap-3'>
      <Button onClick={() => setShown(!shown)} size='sm' variant='outline'>
        {shown ? 'Retire' : 'Show'}
      </Button>
      <MarginNote>{shown && 'Your first answer is still here.'}</MarginNote>
    </div>
  );
}

export const Arriving = meta.story({ play: settled, render: () => <Toggle /> });
