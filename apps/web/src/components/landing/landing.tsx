import { Button } from '@/components/ui/button';
import { LabMark } from '@/components/ui/lab-mark';
import { LiveMark } from '@/components/ui/live-mark';
import type { ReactNode } from 'react';

import { type Entry, GoogleButton } from './google-button';
import { RestartDemo } from './restart-demo';
import { poseOf, RunPanel } from './run-panel';
import { Say, Section } from './section';
import { SharedChat } from './shared-chat';
import { useRun } from './use-run';

const CODE = 'https://github.com/terror/lab';

const pages = [
  { href: '/privacy.html', name: 'Privacy' },
  { href: '/terms.html', name: 'Terms' },
  { href: CODE, name: 'GitHub' },
];

const extras = [
  {
    name: 'Small apps',
    text: 'Ask for one and Lab builds it. It keeps its data, updates live on everyone’s screen and stays on your home page.',
  },
  {
    name: 'Scheduled tasks',
    text: 'Every weekday at 5 PM, or only when something changes.',
  },
  {
    name: 'Memory',
    text: 'Lab remembers what you tell it. Read a memory, change it or have it forgotten.',
  },
  {
    name: 'Shared chats',
    text: 'Bring in family and friends. Lab answers when someone writes @Lab, and everyone in the chat sees all of it.',
  },
];

const inlineLink =
  'text-foreground underline underline-offset-3 hover:decoration-2';

function InviteOnly() {
  return (
    <p className='text-muted-foreground'>
      Invite-only. If your account isn’t invited, ask the admin for an invite.
    </p>
  );
}

export function Landing({
  busy,
  children,
  onSignIn,
}: Entry & { children: ReactNode }) {
  const run = useRun();

  return (
    <div className='overflow-x-clip px-3 text-base md:px-6'>
      <div className='mx-auto max-w-300'>
        <header className='flex h-16 items-center justify-between px-3 md:h-20 md:px-10 xl:px-14'>
          <div className='flex items-center gap-2.5 text-lg font-semibold tracking-tight'>
            <LabMark />
            Lab
          </div>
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
          <div className='relative flex flex-col justify-between gap-x-10 gap-y-8 px-3 pt-6 md:flex-row md:items-end md:px-10 md:pt-4 xl:px-14'>
            <div className='min-w-0 md:pb-7'>
              <h1 className='max-w-180 text-4xl/11 font-semibold tracking-tight text-balance md:text-6xl/16'>
                An agent that sees it through
              </h1>
              <p className='mt-4 mb-6 max-w-150 text-lg/6.5 text-pretty text-muted-foreground md:mt-5 md:mb-7 md:text-lg/7'>
                Give Lab a task in plain words. It makes a plan, runs code,
                searches the web, sends out subagents, and asks before the
                things that need your say. It’s private, for family and friends.
              </p>
              <GoogleButton
                busy={busy}
                className='w-full max-w-90 md:w-auto'
                onSignIn={onSignIn}
              />
              <div className='mt-3 min-h-10 max-w-120 text-sm md:min-h-5'>
                {children || <InviteOnly />}
              </div>
            </div>
            <LiveMark
              className='-mb-1.5 size-24 md:-mb-2.5 md:size-40 bench:-mb-3.5 bench:size-56'
              state={poseOf(run)}
            />
          </div>
          <div aria-hidden='true' className='relative h-1'>
            <span className='absolute right-0 h-1 w-screen bg-shelf' />
          </div>
          <Section className='py-8 md:py-10' side='right'>
            <h2 className='sr-only'>An example run</h2>
            <RunPanel run={run} />
          </Section>
          <Section
            className='flex flex-col justify-between gap-x-16 gap-y-10 bench:flex-row'
            side='left'
          >
            <Say title='It carries on without you'>
              <p>
                Close the tab, or let Lab restart in the middle, and the run
                carries on. The answer is in the chat when you come back.
              </p>
              <p>
                A command that was cut off isn’t simply run again. Lab is told
                it may have finished, and to check first.
              </p>
            </Say>
            <RestartDemo />
          </Section>
          <Section
            className='flex flex-col justify-between gap-x-16 gap-y-10 bench:flex-row'
            side='right'
          >
            <div className='w-full max-w-120'>
              <Say title='The rest of the week'>
                <p>The same agent, for everyday things.</p>
              </Say>
              <dl className='mt-8 flex flex-col gap-5'>
                {extras.map(({ name, text }) => (
                  <div key={name}>
                    <dt className='font-medium'>{name}</dt>
                    <dd className='text-pretty text-muted-foreground'>
                      {text}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
            <SharedChat />
          </Section>
          <Section
            className='flex flex-col justify-between gap-x-16 gap-y-14 bench:flex-row'
            side='left'
          >
            <Say title='Your data'>
              <p>
                No ads, nothing sold, and nothing used to train AI models. The
                admin can’t open your chats in Lab, but does run the server that
                stores them. AI providers and the companies that host Lab handle
                messages too, as the{' '}
                <a className={inlineLink} href='/privacy.html'>
                  privacy page
                </a>{' '}
                explains.
              </p>
              <p>
                The{' '}
                <a className={inlineLink} href={CODE}>
                  code
                </a>{' '}
                is public.
              </p>
            </Say>
            <div className='w-full max-w-120'>
              <Say title='Come in if you’re invited'>
                <p>
                  This Lab opens for invited Google accounts, in the browser, on
                  your phone’s home screen or as a Mac app.
                </p>
              </Say>
              <GoogleButton
                busy={busy}
                className='mt-6 w-full max-w-90 md:w-auto'
                onSignIn={onSignIn}
              />
              <div className='mt-3 text-sm'>
                <InviteOnly />
              </div>
            </div>
          </Section>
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
