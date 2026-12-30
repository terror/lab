import { Button } from '@/components/ui/button';
import { LabMark } from '@/components/ui/lab-mark';
import { LiveMark } from '@/components/ui/live-mark';
import { Monster } from '@/components/ui/monster';
import { useMoment } from '@/lib/feel/moment';
import { type ReactNode, useRef, useState } from 'react';

import { Chat } from './chat';
import { type Entry, GoogleButton } from './google-button';
import { Hero } from './hero';
import { useTranscript } from './use-transcript';

const MOST_LEAN = 9;

const LEAN_PX = 24;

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
  const flask = useRef<HTMLDivElement>(null);
  const leans = useMoment('landing.lean').on;
  const transcript = useTranscript();
  const [eaten, setEaten] = useState(0);
  const [lean, setLean] = useState(0);

  const { latest, written } = transcript;
  const writing = written !== undefined;

  const gulp = useMoment('landing.gulp');
  const hop = useMoment('landing.hop', {
    when: latest !== undefined && !writing,
  });

  function leanTo(question: Element | undefined) {
    if (!flask.current || !question) {
      setLean(0);
      return;
    }

    const from = flask.current.getBoundingClientRect();
    const to = question.getBoundingClientRect();
    const across = to.left + to.width / 2 - from.left - from.width / 2;

    setLean(Math.max(-MOST_LEAN, Math.min(MOST_LEAN, across / LEAN_PX)));
  }

  return (
    <div data-slot='landing' className='overflow-x-clip text-base/7'>
      <header className='mx-auto flex max-w-300 items-center justify-between px-6 py-2 md:py-3.5'>
        <div className='flex items-center gap-2.5 text-lg font-semibold tracking-tight'>
          <LabMark />
          Lab
        </div>
        <Button
          className='h-11 px-4'
          disabled={busy}
          onClick={onSignIn}
          variant='secondary'
        >
          Sign in
        </Button>
      </header>
      <main>
        <Hero
          busy={busy}
          flask={flask}
          lean={leans ? lean : 0}
          onDress={() => hop.play()}
          onSignIn={onSignIn}
          state={gulp.mark ?? hop.mark ?? (writing ? 'thinking' : 'idle')}
        >
          {children}
        </Hero>
        <Chat
          busy={busy}
          onAsk={(question) => {
            setLean(0);
            gulp.play();
            transcript.ask(question);
          }}
          onEaten={setEaten}
          onPoint={leanTo}
          onSignIn={onSignIn}
          transcript={transcript}
        />
        <section className='mt-22 flex flex-col items-center px-6 text-center md:mt-26'>
          <h2 className='mb-6.5 text-4xl/11 font-semibold tracking-tight text-balance md:text-5xl/13'>
            Come in if you’re invited
          </h2>
          <GoogleButton busy={busy} onSignIn={onSignIn} />
          <div className='mt-11 flex h-40.5 w-72 items-end justify-center gap-7.5 border-b-6 md:mt-14'>
            <LiveMark className='-mb-1.5 size-24' />
            <Monster
              className='h-39 w-27'
              eaten={eaten || 1}
              eyes='shut'
              mouth='happy'
            />
          </div>
        </section>
      </main>
      <footer className='mt-6 flex justify-center gap-2 px-6 pb-safe-6 md:mt-10'>
        {pages.map(({ href, name }) => (
          <a
            key={name}
            className='flex h-11 items-center rounded-control px-3 text-sm text-muted-foreground hover:text-foreground'
            href={href}
          >
            {name}
          </a>
        ))}
      </footer>
    </div>
  );
}
