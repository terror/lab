import { CopyAction } from '@/components/shared/copy-action';
import { Button } from '@/components/ui/button';
import { useSignOut, useUser } from '@/lib/data/auth';
import { offerHandoff } from '@/lib/data/handoff';
import { useMutation } from '@tanstack/react-query';

import { StandalonePage } from './standalone-page';

export function TerminalSignIn({ challenge }: { challenge: string }) {
  const { email } = useUser();

  const offer = useMutation({ mutationFn: () => offerHandoff(challenge) });

  const leave = useSignOut();

  if (offer.isSuccess) {
    return (
      <StandalonePage>
        <div className='space-y-2'>
          <h1 className='text-xl font-semibold tracking-tight'>
            Paste this code in your terminal
          </h1>
          <p className='text-sm text-balance text-muted-foreground'>
            It works once, for the next 2 minutes.
          </p>
        </div>
        <div className='flex w-full items-center gap-2 rounded-xl border py-1.5 pr-1.5 pl-4'>
          <code className='min-w-0 flex-1 text-left font-mono text-xs break-all'>
            {offer.data}
          </code>
          <CopyAction text={offer.data} />
        </div>
      </StandalonePage>
    );
  }

  const pending = offer.isPending || leave.isPending;

  return (
    <StandalonePage>
      <div className='flex w-full flex-col gap-2'>
        <h1 className='text-xl font-semibold tracking-tight'>
          Sign in to Lab in your terminal?
        </h1>
        <p className='text-sm text-balance text-muted-foreground'>
          Whoever has the code can use Lab as you. Only continue if you just ran{' '}
          <code className='font-mono'>lab sign-in</code>.
        </p>
        <p className='truncate text-sm text-muted-foreground'>{email}</p>
      </div>
      <div className='flex w-full flex-col gap-3'>
        <Button
          className='h-11 w-full rounded-xl'
          disabled={pending}
          onClick={() => offer.mutate()}
        >
          Show the code
        </Button>
        <Button
          disabled={pending}
          onClick={() => leave.mutate()}
          variant='ghost'
        >
          Use another account
        </Button>
      </div>
    </StandalonePage>
  );
}
