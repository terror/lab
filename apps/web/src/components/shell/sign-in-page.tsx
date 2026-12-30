import { type Entry, GoogleButton } from '@/components/landing/google-button';
import { LabMark } from '@/components/ui/lab-mark';
import { lazyPage } from '@/lib/lazy-page';
import { type ReactNode, Suspense } from 'react';

type SignInPageProps = Entry & { children: ReactNode };

function PlainSignInPage({ busy, children, onSignIn }: SignInPageProps) {
  return (
    <main className='flex min-h-svh items-center justify-center bg-background p-6'>
      <div className='flex w-full max-w-sm animate-in flex-col items-center gap-8 px-8 py-10 text-center duration-story fade-in slide-in-from-bottom-2'>
        <h1 className='sr-only'>Sign in to Lab</h1>
        <LabMark className='size-12' />
        <div className='flex w-full flex-col items-center gap-3'>
          <GoogleButton busy={busy} onSignIn={onSignIn} />
          {children}
        </div>
      </div>
    </main>
  );
}

const Landing = lazyPage(
  () =>
    import('@/components/landing/landing').catch(() => ({
      Landing: PlainSignInPage,
    })),
  'Landing'
);

export function SignInPage(props: SignInPageProps) {
  return (
    <Suspense fallback={<PlainSignInPage {...props} />}>
      <Landing {...props} />
    </Suspense>
  );
}
