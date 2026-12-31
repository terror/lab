import { ErrorMessage } from '@/components/shared/error-message';
import { authClient, refreshSession } from '@/lib/data/auth';
import { acceptHandoff, askBrowser } from '@/lib/data/handoff';
import { signInQueryOptions } from '@/lib/data/sign-in';
import { inDesktopApp, onNative } from '@/lib/desktop/native';
import { inPanel } from '@/lib/extension/panel';
import { SIGN_IN_REFUSALS } from '@lab/protocol/sign-in';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { PasswordSignIn } from './password-sign-in';
import { BrowserPage, preloadSignInPage, SignInPage } from './sign-in-page';

const SESSION_CHECK_MS = 2000;

const refusals = new Map(Object.entries(SIGN_IN_REFUSALS));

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
          {refusals.get(error) ?? 'Couldn’t sign in. Try again.'}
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

function PanelSignIn() {
  const [asked, setAsked] = useState(false);

  useEffect(() => {
    const timer = setInterval(refreshSession, SESSION_CHECK_MS);

    return () => clearInterval(timer);
  }, []);

  return (
    <BrowserPage
      action='Continue in a new tab'
      busy={false}
      onSignIn={() => {
        window.open('/', '_blank');
        setAsked(true);
      }}
    >
      {asked && (
        <output className='text-sm text-muted-foreground'>
          Finish signing in from the new tab.
        </output>
      )}
    </BrowserPage>
  );
}

export function SignIn() {
  const methods = useQuery(signInQueryOptions);

  useEffect(preloadSignInPage, []);

  if (inPanel()) {
    return <PanelSignIn />;
  }

  if (methods.isPending) {
    return null;
  }

  const passwords = methods.data?.passwords ?? false;

  if (inDesktopApp()) {
    return <DesktopSignIn passwords={passwords} />;
  }

  return passwords ? <PasswordSignIn /> : <BrowserSignIn />;
}
