import { SeasonalMark } from '@/components/shared/seasonal-mark';
import { AutosizeTextarea } from '@/components/ui/autosize-textarea';
import { SampleCard } from '@/components/ui/sample-card';
import { composing } from '@/lib/composing';
import { keepFirstRequest, readFirstRequest } from '@/lib/data/first-request';
import { landingSamples } from '@/lib/data/samples';
import { useMoment } from '@/lib/feel/moment';
import { focusBlank } from '@/lib/focus';
import { useTouch } from '@/lib/media';
import { SceneLayer } from '@/scenes/scene-layer';
import { sceneFor } from '@/scenes/scenes';
import { Link } from '@tanstack/react-router';
import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';

import { type Entry, GoogleButton } from './google-button';

const CHECK_MS = 10_000;

const LONGEST = 4_000;

const link = 'font-medium text-foreground underline underline-offset-3';

export function Ending({
  busy,
  children,
  onSignIn,
}: Entry & { children: ReactNode }) {
  const [{ text: request, until }, setRequest] = useState(readFirstRequest);
  const [day] = useState(() => new Date());
  const staged = useMoment('home.scene').on;
  const scene = sceneFor('auto', day);
  const touch = useTouch();
  const input = useRef<HTMLTextAreaElement>(null);

  const change = (next: string) => setRequest(keepFirstRequest(next));

  useEffect(() => {
    if (!until) {
      return undefined;
    }

    const check = setInterval(() => {
      if (Date.now() >= until) {
        setRequest(keepFirstRequest(''));
      }
    }, CHECK_MS);

    return () => clearInterval(check);
  }, [until]);

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const { selectionEnd, selectionStart } = event.currentTarget;

    if (touch || event.key !== 'Enter' || event.shiftKey || composing(event)) {
      return;
    }

    event.preventDefault();

    if (
      !busy &&
      request.trim() &&
      request.slice(selectionStart, selectionEnd) !== '…'
    ) {
      onSignIn();
    }
  };

  return (
    <section
      aria-labelledby='first-request'
      className='relative left-1/2 w-screen -translate-x-1/2 overflow-hidden'
    >
      {staged && scene && (
        <SceneLayer day={day} draft={request} scene={scene} sending={busy} />
      )}
      <div className='relative mx-auto flex max-w-3xl flex-col px-3 pt-24 pb-28 md:px-6 md:pt-36 md:pb-40'>
        <div className='flex flex-col items-center gap-4 pb-7 text-center'>
          <SeasonalMark className='size-10' />
          <h2
            className='text-3xl font-semibold tracking-tight text-balance sm:text-4xl'
            id='first-request'
          >
            What should Lab do first?
          </h2>
        </div>
        <div
          className='flex flex-col rounded-3xl border bg-card shadow-sm focus-ring-within'
          data-slot='composer-box'
        >
          <AutosizeTextarea
            ref={input}
            aria-label='Message'
            className='resize-none bg-transparent px-5 pt-4 pb-2 leading-snug outline-none placeholder:text-muted-foreground'
            maxLength={LONGEST}
            maxRows={8}
            minRows={1}
            onChange={({ target }) => change(target.value)}
            onKeyDown={onKeyDown}
            placeholder='Ask anything…'
            value={request}
          />
          <div className='flex justify-end p-2.5'>
            <GoogleButton
              busy={busy}
              className='h-10 min-w-0 rounded-full px-4 text-sm'
              onSignIn={onSignIn}
            />
          </div>
        </div>
        {children ? (
          <div aria-hidden className='pt-3 text-center text-sm'>
            {children}
          </div>
        ) : (
          <p className='pt-3 text-center text-xs text-muted-foreground'>
            It’ll be waiting in your message box, ready to send.
          </p>
        )}
        <div className='@container pt-6'>
          <ul
            aria-label='Samples'
            className='grid gap-2 @2xl:grid-cols-3 @2xl:gap-3'
          >
            {landingSamples.map(({ prompt, ...sample }) => (
              <li key={sample.title} className='flex'>
                <SampleCard
                  {...sample}
                  onClick={() => {
                    flushSync(() => change(prompt));
                    focusBlank(input.current);
                  }}
                />
              </li>
            ))}
          </ul>
        </div>
        <p className='pt-8 text-center text-sm text-muted-foreground'>
          Or look around first. Read the{' '}
          <Link className={link} params={{ _splat: '' }} to='/docs/$'>
            documentation
          </Link>{' '}
          or see{' '}
          <Link className={link} to='/changelog'>
            what’s new
          </Link>
          .
        </p>
      </div>
    </section>
  );
}
