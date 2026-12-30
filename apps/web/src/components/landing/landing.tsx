import { BenchPicture } from '@/components/ui/bench-picture';
import { Button } from '@/components/ui/button';
import { LabMark } from '@/components/ui/lab-mark';
import { PourFlask } from '@/components/ui/pour-flask';
import { useMoment } from '@/lib/feel/moment';
import { type ReactNode, useState } from 'react';

import { CatApp } from './cat-app';
import { FrontDoor } from './front-door';
import { type Entry, GoogleButton } from './google-button';
import { MemoryJars } from './memory-jars';
import { fizz } from './nudges';
import { PourBench } from './pour-bench';
import { Say } from './say';
import { SharedChat } from './shared-chat';
import { Bay, Board, Note, SharedShelf, Shelf, Upright } from './shelf';
import { Thing } from './thing';
import { TicketWatch } from './ticket-watch';
import { inSeason, wardrobe } from './wardrobe';
import { WithinReach } from './within-reach';

const CODE = 'https://github.com/terror/lab';

const pages = [
  { href: '/privacy.html', name: 'Privacy' },
  { href: '/terms.html', name: 'Terms' },
  { href: CODE, name: 'GitHub' },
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
  const dresses = useMoment('landing.dress').on;
  const pokes = useMoment('landing.poke').on;
  const [dressed, setDressed] = useState(false);
  const [worn, setWorn] = useState(inSeason);

  const outfit = wardrobe[worn];

  return (
    <div data-slot='landing' className='overflow-x-clip px-3 text-base md:px-6'>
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
          <div className='px-3 pt-6 pb-8 md:px-10 md:pt-10 md:pb-14 xl:px-14'>
            <h1 className='max-w-180 text-4xl/11 font-semibold tracking-tight text-balance md:text-6xl/16'>
              A chat that hands you the finished thing
            </h1>
            <p className='mt-4 max-w-120 text-lg/6.5 text-pretty text-muted-foreground md:mt-5 md:text-lg/7'>
              Lab is a private assistant for family and friends. Ask in plain
              words and it looks things up, makes pictures, builds small apps
              and keeps an eye on things.
            </p>
            <GoogleButton
              busy={busy}
              className='mt-6 w-full max-w-90 md:mt-7 md:w-auto'
              onSignIn={onSignIn}
            />
            <div className='mt-3 min-h-10 max-w-120 text-sm md:min-h-5'>
              {children || <InviteOnly />}
            </div>
          </div>
          <PourBench
            dressed={dressed && dresses}
            label={outfit?.label ?? ''}
            look={outfit?.look}
            onDress={(step) => {
              setDressed(true);
              setWorn((worn + step + wardrobe.length) % wardrobe.length);
            }}
          />
          <Shelf narrow='left' wide='right'>
            <Say title='Apps that stay on the shelf'>
              <p>
                Lab builds a small app from a sentence. It remembers its data,
                updates live on everyone’s screen, and stays on your home page
                after the chat is done.
              </p>
              <p>This one stops the cat being fed twice.</p>
            </Say>
            <CatApp />
          </Shelf>
          <SharedShelf wide='left'>
            <Bay
              narrow='right'
              intro={
                <Say title='Quiet until there’s news'>
                  <p>
                    Schedule a task for every weekday at 5 PM, or ask Lab to
                    watch for something. If nothing happens, you hear nothing.
                  </p>
                </Say>
              }
            >
              <TicketWatch />
            </Bay>
            <Bay
              narrow='left'
              intro={
                <Say title='Memory you can open'>
                  <p>
                    Lab remembers what you tell it. Read a memory, change it, or
                    have it forgotten.
                  </p>
                </Say>
              }
            >
              <MemoryJars />
            </Bay>
          </SharedShelf>
          <Shelf className='bench:flex-row-reverse' narrow='right' wide='right'>
            <Say title='Lab waits to hear its name'>
              <p>
                Share a chat and talk as usual. Lab answers when someone writes
                @Lab, and everyone in the chat sees all of it.
              </p>
            </Say>
            <SharedChat />
          </Shelf>
          <WithinReach />
          <SharedShelf wide='right'>
            <Bay
              narrow='right'
              intro={
                <Say title='Getting in'>
                  <p>
                    One person runs Lab, for family and friends. It opens for
                    invited Google accounts only, so ask the admin for an
                    invite. Then use it in the browser, from your phone’s home
                    screen, or as a Mac app.
                  </p>
                </Say>
              }
            >
              <FrontDoor />
            </Bay>
            <Bay
              narrow='left'
              intro={
                <Say title='Your data'>
                  <p>
                    No ads, nothing sold, and nothing used to train AI models.
                    The admin can’t open your chats in Lab, but does run the
                    server that stores them. AI providers and the companies that
                    host Lab handle messages too, as the privacy page explains.
                  </p>
                  <p>
                    The{' '}
                    <a className={inlineLink} href={CODE}>
                      code
                    </a>{' '}
                    is public.
                  </p>
                </Say>
              }
            >
              <Thing className='w-24' href='/privacy.html' label='Privacy page'>
                <BenchPicture name='privacy' />
              </Thing>
              <Note>
                <p className='text-muted-foreground'>
                  What Lab stores, and who else handles it
                </p>
              </Note>
            </Bay>
          </SharedShelf>
          <section className='relative flex flex-col items-center px-3 pt-16 text-center md:px-10 md:pt-26 xl:px-14'>
            <Upright narrow='right' wide='left' />
            <Board className='right-0 left-auto w-screen bench:right-auto bench:left-0' />
            <h2 className='text-3xl/9 font-semibold tracking-tight text-balance md:text-4xl/10'>
              Come in if you’re invited
            </h2>
            <p className='mt-4 mb-6 text-lg/7 text-balance text-muted-foreground'>
              Bring a chore list, a sofa or a question.
            </p>
            <GoogleButton
              busy={busy}
              className='w-full max-w-90 md:w-auto'
              onSignIn={onSignIn}
            />
            <div className='mt-3 text-sm text-balance'>
              <InviteOnly />
            </div>
            <Button
              aria-label='Poke the other flask'
              className='mt-36 -mb-2.5 flex h-auto rounded-card p-0'
              onClick={({ currentTarget }) => {
                if (pokes) {
                  fizz(currentTarget);
                }
              }}
              variant='link'
            >
              <PourFlask
                className='size-40'
                dressed={dressed && dresses}
                look={outfit?.look}
              />
            </Button>
            <footer className='flex h-22 w-full items-start justify-between pt-3 text-sm text-muted-foreground md:h-24 md:pt-5'>
              <span className='flex h-11 items-center'>Lab</span>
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
          </section>
        </main>
      </div>
    </div>
  );
}
