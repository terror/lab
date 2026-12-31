import { connect } from '@/lib/server';
import { useActionState } from 'react';

import { StandalonePage } from './standalone-page';
import { Button } from './ui/button';

type Attempt = { address: string; error?: string };

async function attempt(_last: Attempt, form: FormData): Promise<Attempt> {
  const typed = form.get('address');
  const address = typeof typed === 'string' ? typed : '';

  try {
    await connect(address);

    return { address };
  } catch (error) {
    return {
      address,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export function Connect() {
  const [{ address, error }, submit, connecting] = useActionState(attempt, {
    address: '',
  });

  return (
    <StandalonePage>
      <div className='space-y-2'>
        <h1 className='text-xl font-semibold tracking-tight'>
          Where is your Lab?
        </h1>
        <p className='text-sm text-balance text-muted-foreground'>
          Enter the address you open it at in your browser.
        </p>
      </div>
      <form action={submit} className='flex w-full flex-col gap-3'>
        <input
          aria-label='Address'
          autoCapitalize='off'
          autoComplete='off'
          className='h-11 w-full rounded-xl border border-input bg-transparent px-3.5 text-sm placeholder:text-muted-foreground'
          defaultValue={address}
          name='address'
          placeholder='lab.example.com'
          readOnly={connecting}
          spellCheck='false'
        />
        {error !== undefined && (
          <p className='text-sm text-destructive' role='alert'>
            {error}
          </p>
        )}
        <Button disabled={connecting} size='large' type='submit'>
          {connecting ? 'Connecting…' : 'Connect'}
        </Button>
      </form>
    </StandalonePage>
  );
}
