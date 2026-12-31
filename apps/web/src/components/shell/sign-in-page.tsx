import { type Entry, GoogleButton } from '@/components/landing/google-button';
import { Button } from '@/components/ui/button';
import { lazyPage } from '@/lib/lazy-page';
import { type ReactNode, Suspense } from 'react';

import { StandalonePage } from './standalone-page';

type SignInPageProps = Entry & { children: ReactNode };

function PlainSignInPage({ busy, children, onSignIn }: SignInPageProps) {
  return (
    <StandalonePage>
      <h1 className='sr-only'>Sign in to Lab</h1>
      <div className='flex w-full flex-col items-center gap-3'>
        <GoogleButton busy={busy} onSignIn={onSignIn} />
        {children}
      </div>
    </StandalonePage>
  );
}

export function BrowserPage({
  action = 'Continue in your browser',
  busy,
  children,
  onSignIn,
}: SignInPageProps & { action?: string }) {
  return (
    <StandalonePage>
      <h1 className='text-xl font-semibold tracking-tight'>Sign in to Lab</h1>
      <div className='flex w-full flex-col items-center gap-3'>
        <Button
          className='h-11 w-full rounded-xl'
          disabled={busy}
          onClick={onSignIn}
        >
          {action}
        </Button>
        {children}
      </div>
    </StandalonePage>
  );
}

const Landing = lazyPage(
  () =>
    import('@/components/landing/landing').catch(() => ({
      Landing: PlainSignInPage,
    })),
  'Landing'
);

export function preloadSignInPage() {
  void Landing.preload?.();
}

export function SignInPage(props: SignInPageProps) {
  return (
    <Suspense>
      <Landing {...props} />
    </Suspense>
  );
}
