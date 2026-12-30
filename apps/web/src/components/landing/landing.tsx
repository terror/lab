import { Button } from '@/components/ui/button';
import { LabMark } from '@/components/ui/lab-mark';
import { LiveMark } from '@/components/ui/live-mark';
import type { ReactNode } from 'react';

import { type Entry, GoogleButton } from './google-button';
import { WorkspaceShot } from './workspace-shot';

const pages = [
  { href: '/privacy.html', name: 'Privacy' },
  { href: '/terms.html', name: 'Terms' },
  { href: 'https://github.com/terror/lab', name: 'GitHub' },
];

export function Landing({
  busy,
  children,
  onSignIn,
}: Entry & { children: ReactNode }) {
  return (
    <div className='px-3 text-base md:px-6'>
      <div className='mx-auto max-w-300'>
        <header className='flex h-16 items-center justify-between px-3 md:h-20 md:px-10 xl:px-14'>
          <LabMark />
          <Button
            className='h-11 px-4 text-base'
            disabled={busy}
            onClick={onSignIn}
            variant='secondary'
          >
            Sign in
          </Button>
        </header>
        <main>
          <div className='flex flex-col justify-between gap-x-10 gap-y-8 px-3 pt-6 md:flex-row md:items-end md:px-10 md:pt-4 xl:px-14'>
            <div className='min-w-0 md:pb-7'>
              <h1 className='max-w-180 text-4xl/11 font-semibold tracking-tight text-balance md:text-6xl/16'>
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
                  <p className='text-muted-foreground'>
                    Invite-only. If your account isn’t invited, ask the admin
                    for an invite.
                  </p>
                )}
              </div>
            </div>
            <LiveMark className='size-24 md:mb-4.5 md:size-40 bench:mb-3.5 bench:size-56' />
          </div>
          <div className='px-3 pt-8 pb-10 md:px-10 md:pt-10 md:pb-16 xl:px-14'>
            <WorkspaceShot />
          </div>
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
