import { SeasonalMark } from '@/components/shared/seasonal-mark';
import { Button } from '@/components/ui/button';
import { Link, useMatches } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { Ending } from './ending';
import { Films } from './films';
import { type Entry, GoogleButton } from './google-button';
import { WorkspaceShot } from './workspace-shot';

const pages = [
  { href: '/privacy.html', name: 'Privacy' },
  { href: '/terms.html', name: 'Terms' },
  { href: 'https://github.com/terror/lab', name: 'GitHub' },
];

const page = 'h-11 px-2 text-sm md:px-4 md:text-base';

export function Landing({
  busy,
  children,
  onSignIn,
}: Entry & { children: ReactNode }) {
  const home = useMatches({
    select: (matches) =>
      matches.at(-1)?.pathname === '/' &&
      !('people' in (matches.at(-1)?.search ?? {})),
  });

  return (
    <div
      className='flex min-h-svh flex-col overflow-x-clip px-3 text-base md:px-6'
      data-long-page=''
    >
      <div className='mx-auto flex w-full max-w-400 flex-1 flex-col'>
        <header className='flex h-20 items-center justify-between px-3 md:px-10 xl:px-14'>
          <SeasonalMark className='mt-3' />
          <div className='flex items-center gap-1'>
            <Button asChild className={page} variant='ghost'>
              <Link params={{ _splat: '' }} to='/docs/$'>
                Documentation
              </Link>
            </Button>
            <Button asChild className={page} variant='ghost'>
              <Link to='/changelog'>Changelog</Link>
            </Button>
            <Button
              className='h-11 px-3 text-sm md:px-4 md:text-base'
              disabled={busy}
              onClick={onSignIn}
              variant='secondary'
            >
              Sign in
            </Button>
          </div>
        </header>
        <main className='flex-1'>
          <div className='flex flex-col gap-10 px-3 py-6 md:px-10 bench:flex-row bench:items-center bench:gap-14 bench:pt-10 bench:pb-18 xl:px-14'>
            <div className='shrink-0 bench:w-96'>
              <h1 className='max-w-180 text-4xl/11 font-semibold tracking-tight text-balance md:text-5xl/13'>
                Your household AI workspace
              </h1>
              <p className='mt-4 mb-6 max-w-150 text-lg/6.5 text-pretty text-muted-foreground md:mt-5 md:mb-7 md:text-lg/7'>
                Give Lab a task in plain words. It plans, searches the web, runs
                code, and asks when it needs your say.
              </p>
              <GoogleButton
                busy={busy}
                className='w-full max-w-90 md:w-auto'
                onSignIn={onSignIn}
              />
              <div className='mt-3 min-h-10 max-w-120 text-sm md:min-h-5'>
                {children || (
                  <p className='text-balance text-muted-foreground'>
                    Invite-only. If your account isn’t invited, ask the admin
                    for an invite.
                  </p>
                )}
              </div>
            </div>
            <div className='min-w-0 flex-1'>
              <WorkspaceShot />
            </div>
          </div>
          <Films />
          {home && (
            <Ending busy={busy} onSignIn={onSignIn}>
              {children}
            </Ending>
          )}
        </main>
        <footer className='flex h-20 items-center justify-between px-3 text-sm text-muted-foreground md:px-10 xl:px-14'>
          <span>Lab</span>
          <nav aria-label='Footer' className='flex gap-4.5 md:gap-6'>
            {pages.map(({ href, name }) => (
              <a
                key={name}
                className='flex h-11 items-center hover:text-foreground'
                href={href}
              >
                {name}
              </a>
            ))}
          </nav>
        </footer>
      </div>
    </div>
  );
}
