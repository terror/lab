import { Button } from '@/components/ui/button';
import { useSignOut, useUser } from '@/lib/data/auth';
import { desktopLink, offerHandoff } from '@/lib/data/handoff';
import { useMutation } from '@tanstack/react-query';

import { StandalonePage } from './standalone-page';

export function OpenDesktop({ challenge }: { challenge: string }) {
  const { email } = useUser();

  const open = useMutation({
    mutationFn: () => offerHandoff(challenge),
    onSuccess: (token) => window.location.assign(desktopLink(token)),
  });

  const leave = useSignOut();

  return (
    <StandalonePage>
      <div className='space-y-2'>
        <h1 className='text-xl font-semibold tracking-tight'>
          {open.isSuccess
            ? 'Continue in the Lab app'
            : 'Sign in to the Lab app'}
        </h1>
        <p className='text-sm text-balance text-muted-foreground'>
          {open.isSuccess ? 'You can close this tab.' : email}
        </p>
      </div>
      <div className='flex w-full flex-col gap-3'>
        <Button
          className='h-11 w-full rounded-xl'
          disabled={open.isPending || leave.isPending}
          onClick={() => open.mutate()}
          variant={open.isSuccess ? 'ghost' : 'default'}
        >
          {open.isSuccess ? 'Open Lab again' : 'Open Lab'}
        </Button>
        {!open.isSuccess && (
          <Button
            disabled={open.isPending || leave.isPending}
            onClick={() => leave.mutate()}
            variant='ghost'
          >
            Use another account
          </Button>
        )}
      </div>
    </StandalonePage>
  );
}
