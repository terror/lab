import { ErrorMessage } from '@/components/shared/error-message';
import { LabMark } from '@/components/shared/lab-mark';
import { Button } from '@/components/ui/button';
import { signOut, useUser } from '@/lib/data/auth';
import { offerHandoff } from '@/lib/data/handoff';
import { useMutation, useQueryClient } from '@tanstack/react-query';

export function OpenDesktop({ challenge }: { challenge: string }) {
  const { email } = useUser();
  const queryClient = useQueryClient();

  const open = useMutation({
    meta: { inlineError: true },
    mutationFn: () => offerHandoff(challenge),
    onSuccess: (url) => window.location.assign(url),
  });

  const leave = useMutation({
    meta: { inlineError: true },
    mutationFn: () => signOut(queryClient),
  });

  const error = open.error ?? leave.error;

  return (
    <main className='flex min-h-svh items-center justify-center bg-background p-6'>
      <div className='flex w-full max-w-sm animate-in flex-col items-center gap-8 px-8 py-10 text-center duration-story fade-in slide-in-from-bottom-2'>
        <LabMark className='size-12' />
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
          {error && <ErrorMessage>{error.message}</ErrorMessage>}
        </div>
      </div>
    </main>
  );
}
