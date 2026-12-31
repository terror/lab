import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { useMoment } from '@/lib/feel/moment';
import { useMediaQuery } from '@/lib/media';
import { useCallback, useEffect, useState } from 'react';

import { appFilm } from './app-film';
import { askFilm } from './ask-film';
import { chatFilm } from './chat-film';
import { Film, type FilmReel } from './film';
import { scheduleFilm } from './schedule-film';

const NEXT_MS = 1_600;

const STEPS = 24;

type Entry = { film: FilmReel; title: string; words: string };

const entries: readonly [Entry, ...Entry[]] = [
  {
    film: appFilm,
    title: 'Ask for an app',
    words:
      'Describe it in a sentence. Lab builds it right in the chat, and everyone you share it with can use it.',
  },
  {
    film: scheduleFilm,
    title: 'Put it on a schedule',
    words:
      'Dinners every Sunday, the news every morning. Lab does it on time, even when you’re not there.',
  },
  {
    film: askFilm,
    title: 'It asks first',
    words: 'Before Lab shares an app, it stops and waits for you to approve.',
  },
  {
    film: chatFilm,
    title: 'Bring everyone in',
    words:
      'Share a chat and talk as usual. Lab answers when someone writes @Lab.',
  },
];

const steps = Array.from({ length: STEPS }, (_, step) => step);

function Picker() {
  const autoplay = useMoment('landing.film').on;
  const [{ entry, run }, setShown] = useState({ entry: entries[0], run: 0 });
  const [step, setStep] = useState(0);
  const [ended, setEnded] = useState(false);

  const show = useCallback((next: Entry) => {
    setShown((current) => ({ entry: next, run: current.run + 1 }));
    setStep(0);
    setEnded(false);
  }, []);

  const onProgress = useCallback((progress: number) => {
    setStep(Math.round(progress * STEPS));
    setEnded(progress >= 1);
  }, []);

  const next = entries[entries.indexOf(entry) + 1];

  useEffect(() => {
    if (!autoplay || !ended || !next) {
      return undefined;
    }

    const timer = window.setTimeout(() => show(next), NEXT_MS);

    return () => window.clearTimeout(timer);
  }, [autoplay, ended, next, show]);

  return (
    <section
      aria-label='What Lab does'
      className='flex items-center gap-14 px-10 pt-18 pb-24 xl:px-14'
    >
      <div className='flex w-96 shrink-0 flex-col gap-1'>
        {entries.map((option) => (
          <Collapsible
            key={option.title}
            className='py-1'
            onOpenChange={() => show(option)}
            open={option === entry}
          >
            <h2>
              <CollapsibleTrigger asChild>
                <Button
                  className='h-auto w-full justify-start px-0 py-2 text-3xl font-semibold tracking-tight hover:bg-transparent aria-expanded:bg-transparent'
                  variant='quiet'
                >
                  {option.title}
                </Button>
              </CollapsibleTrigger>
            </h2>
            <CollapsibleContent className='overflow-hidden motion-reduce:animate-none data-open:animate-collapsible-down data-closed:animate-collapsible-up'>
              <p className='pb-4 text-base/6.5 text-pretty text-muted-foreground'>
                {option.words}
              </p>
              <div aria-hidden className='mb-2 flex gap-1.5'>
                {steps.map((mark) => (
                  <span
                    key={mark}
                    className='size-1.5 bg-border data-on:bg-foreground'
                    data-on={mark < step || undefined}
                  />
                ))}
              </div>
            </CollapsibleContent>
          </Collapsible>
        ))}
      </div>
      <Film
        key={run}
        className='h-150 min-w-0 flex-1'
        film={entry.film}
        following={run > 0}
        onProgress={onProgress}
      />
    </section>
  );
}

function Stack() {
  return (
    <div className='flex flex-col gap-18 px-3 pt-14 pb-10 md:gap-30 md:px-10 md:pt-18 md:pb-24'>
      {entries.map(({ film, title, words }) => (
        <section key={title}>
          <h2 className='text-3xl font-semibold tracking-tight md:text-5xl/13'>
            {title}
          </h2>
          <p className='mt-3 mb-6 max-w-140 text-base/6.5 text-pretty text-muted-foreground md:text-lg/7'>
            {words}
          </p>
          <Film className='h-120 md:h-160' film={film} />
        </section>
      ))}
    </div>
  );
}

export function Films() {
  const wide = useMediaQuery('(min-width: 70rem)');

  return wide ? <Picker /> : <Stack />;
}
