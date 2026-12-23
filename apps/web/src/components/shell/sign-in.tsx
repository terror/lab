import { ErrorMessage } from '@/components/shared/error-message';
import { LabMark } from '@/components/shared/lab-mark';
import { LoadError } from '@/components/shared/load-error';
import { GoogleLogo } from '@/components/shell/google-logo';
import { Button } from '@/components/ui/button';
import { authClient } from '@/lib/data/auth';
import { acceptHandoff, askBrowser, signInFromPhone } from '@/lib/data/handoff';
import { inDesktopApp, inPhoneApp, onNative } from '@/lib/native';
import { useMutation, useQuery } from '@tanstack/react-query';
import { type ReactNode, useEffect } from 'react';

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

function SignInPage({
  children,
  disabled,
  onSignIn,
}: {
  children: ReactNode;
  disabled: boolean;
  onSignIn: () => void;
}) {
  return (
    <main className='flex min-h-svh items-center justify-center bg-background p-6'>
      <div className='flex w-full max-w-sm animate-in flex-col items-center gap-8 px-8 py-10 text-center duration-story fade-in slide-in-from-bottom-2'>
        <h1 className='sr-only'>Sign in to Lab</h1>
        <LabMark className='size-12' />
        <div className='flex w-full flex-col gap-3'>
          <Button
            className='h-11 w-full gap-3 rounded-xl'
            disabled={disabled}
            onClick={onSignIn}
            variant='secondary'
          >
            <GoogleLogo className='size-5' />
            Continue with Google
          </Button>
          {children}
        </div>
      </div>
    </main>
  );
}

function BrowserSignIn() {
  const { pathname, search } = window.location;

  const error = new URLSearchParams(search).get('error');

  const signIn = useMutation({
    mutationFn: () =>
      authClient.signIn.social({
        provider: 'google',
        callbackURL: error ? '/' : `${pathname}${search}`,
        errorCallbackURL: '/',
      }),
  });

  return (
    <SignInPage disabled={signIn.isPending} onSignIn={() => signIn.mutate()}>
      {error && (
        <ErrorMessage>
          {errors.get(error) ?? 'Couldn’t sign in. Try again.'}
        </ErrorMessage>
      )}
    </SignInPage>
  );
}

function DesktopSignIn() {
  const ask = useMutation({ mutationFn: askBrowser });

  const accept = useMutation({
    meta: { inlineError: true },
    mutationFn: ({ token, verifier }: { token: string; verifier: string }) =>
      acceptHandoff(token, verifier),
  });

  const verifier = ask.data;
  const { mutate } = accept;

  useEffect(
    () =>
      verifier === undefined
        ? undefined
        : onNative('lab:signed-in', (token) => mutate({ token, verifier })),
    [mutate, verifier]
  );

  return (
    <SignInPage
      disabled={ask.isPending || accept.isPending}
      onSignIn={() => {
        accept.reset();
        ask.mutate();
      }}
    >
      {accept.error ? (
        <ErrorMessage>{accept.error.message}</ErrorMessage>
      ) : (
        verifier && (
          <output className='text-sm text-muted-foreground'>
            Finish signing in from your browser.
          </output>
        )
      )}
    </SignInPage>
  );
}

function PhoneSignIn() {
  const signIn = useQuery({
    gcTime: 0,
    queryFn: signInFromPhone,
    queryKey: ['phone-sign-in'],
    retry: false,
  });

  return (
    signIn.isError && (
      <main className='flex min-h-svh items-center justify-center bg-background p-6'>
        <LoadError onRetry={() => signIn.refetch()} subject='Lab' />
      </main>
    )
  );
}

export function SignIn() {
  if (inPhoneApp()) {
    return <PhoneSignIn />;
  }

  return inDesktopApp() ? <DesktopSignIn /> : <BrowserSignIn />;
}
