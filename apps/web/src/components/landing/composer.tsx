import { Button } from '@/components/ui/button';
import { ArrowUp } from 'lucide-react';
import { type RefObject, useState } from 'react';

const LONGEST = 160;

export function Composer({
  input,
  onSend,
}: {
  input: RefObject<HTMLInputElement | null>;
  onSend: (words: string, from: DOMRect) => void;
}) {
  const [draft, setDraft] = useState('');

  const words = draft.trim();

  return (
    <div
      data-slot='landing-dock'
      className='pointer-events-none sticky bottom-0 z-5 pt-6 pb-safe-3 *:pointer-events-auto'
    >
      <form
        className='flex h-15 items-center rounded-3xl border bg-card pr-3 shadow-sm focus-ring-within'
        onSubmit={(event) => {
          event.preventDefault();

          if (words !== '') {
            onSend(words, event.currentTarget.getBoundingClientRect());
            setDraft('');
          }
        }}
      >
        <input
          ref={input}
          aria-label='Message'
          autoComplete='off'
          className='h-full min-w-0 flex-1 bg-transparent pr-3 pl-5 text-base placeholder:text-muted-foreground'
          maxLength={LONGEST}
          onChange={({ target }) => setDraft(target.value)}
          placeholder='Ask Lab about Lab…'
          value={draft}
        />
        <Button
          aria-label='Send'
          className='size-9 rounded-full'
          size='icon'
          type='submit'
          variant={words === '' ? 'secondary' : 'default'}
        >
          <ArrowUp aria-hidden='true' />
        </Button>
      </form>
      <p className='mt-2.5 text-center text-sm text-muted-foreground'>
        An example, with answers written in advance.
      </p>
    </div>
  );
}
