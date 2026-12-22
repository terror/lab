import { ErrorMessage } from '@/components/shared/error-message';
import { LabMark } from '@/components/shared/lab-mark';
import { GoogleLogo } from '@/components/shell/google-logo';
import { Button } from '@/components/ui/button';
import { authClient } from '@/lib/data/auth';
import { useMutation } from '@tanstack/react-query';

const errors = new Map([
  [
    'not_allowed',
    'This account isn’t invited to Lab. Ask the admin for an invite.',
  ],
  [
    'removed',
    'You’re no longer part of Lab. Ask the admin if you want to come back.',
  ],
  [
    'suspended',
    'Your access to Lab is suspended. Ask the admin to restore it.',
  ],
]);

export function SignIn() {
  const error = new URLSearchParams(window.location.search).get('error');

  const signIn = useMutation({
    mutationFn: () =>
      authClient.signIn.social({
        provider: 'google',
        callbackURL: '/',
        errorCallbackURL: '/',
      }),
  });

  return (
    <main className='flex min-h-svh items-center justify-center bg-background p-6'>
      <div className='flex w-full max-w-sm animate-in flex-col items-center gap-8 px-8 py-10 text-center duration-story fade-in slide-in-from-bottom-2'>
        <h1 className='sr-only'>Sign in to Lab</h1>
        <LabMark className='size-12' />
        <div className='flex w-full flex-col gap-3'>
          <Button
            className='h-11 w-full gap-3 rounded-xl'
            disabled={signIn.isPending}
            onClick={() => signIn.mutate()}
            variant='secondary'
          >
            <GoogleLogo className='size-5' />
            Continue with Google
          </Button>
          {error && (
            <ErrorMessage>
              {errors.get(error) ?? 'Couldn’t sign in. Try again.'}
            </ErrorMessage>
          )}
        </div>
      </div>
    </main>
  );
}
