import { ErrorMessage } from '@/components/shared/error-message';
import { authClient } from '@/lib/data/auth';
import { acceptHandoff, askBrowser } from '@/lib/data/handoff';
import { signInQueryOptions } from '@/lib/data/sign-in';
import { inDesktopApp, onNative } from '@/lib/desktop/native';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';

import { PasswordSignIn } from './password-sign-in';
import { BrowserPage, preloadSignInPage, SignInPage } from './sign-in-page';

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

function BrowserSignIn() {
  const { pathname, search } = window.location;

  const error = new URLSearchParams(search).get('error');

  const signIn = useMutation({
    mutationFn: async () => {
      const result = await authClient.signIn.social({
        provider: 'google',
        callbackURL: error ? '/' : `${pathname}${search}`,
        errorCallbackURL: '/',
      });

      if (result.error) {
        throw new Error('Couldn’t sign in. Try again.');
      }
    },
  });

  return (
    <SignInPage busy={signIn.isPending} onSignIn={() => signIn.mutate()}>
      {error && (
        <ErrorMessage>
          {errors.get(error) ?? 'Couldn’t sign in. Try again.'}
        </ErrorMessage>
      )}
    </SignInPage>
  );
}

function DesktopSignIn({ passwords }: { passwords: boolean }) {
  const ask = useMutation({ mutationFn: askBrowser });

  const accept = useMutation({
    mutationFn: ({ token, verifier }: { token: string; verifier: string }) =>
      acceptHandoff(token, verifier),
  });

  const Page = passwords ? BrowserPage : SignInPage;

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
    <Page
      busy={ask.isPending || accept.isPending}
      onSignIn={() => {
        accept.reset();
        ask.mutate();
      }}
    >
      {verifier && !accept.isError && (
        <output className='text-sm text-muted-foreground'>
          Finish signing in from your browser.
        </output>
      )}
    </Page>
  );
}

export function SignIn() {
  const methods = useQuery(signInQueryOptions);

  useEffect(preloadSignInPage, []);

  if (methods.isPending) {
    return null;
  }

  const passwords = methods.data?.passwords ?? false;

  if (inDesktopApp()) {
    return <DesktopSignIn passwords={passwords} />;
  }

  return passwords ? <PasswordSignIn /> : <BrowserSignIn />;
}
