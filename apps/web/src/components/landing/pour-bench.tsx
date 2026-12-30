import { BenchPicture } from '@/components/ui/bench-picture';
import { Button } from '@/components/ui/button';
import type { Look } from '@/components/ui/outfit';
import { PourFlask } from '@/components/ui/pour-flask';
import { Sofa } from '@/components/ui/sofa';
import { useMoment } from '@/lib/feel/moment';
import { cn } from '@/lib/utils';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { type ReactNode, useEffect, useLayoutEffect, useRef } from 'react';

import { Chores } from './chores';
import { Comet } from './comet';
import { DinnerTask } from './dinner-task';
import { type Item, items } from './items';
import { fizz, giveBack, jolt, toss } from './nudges';
import { ObjectLabel, objectButton } from './object-label';
import { Board, Upright } from './shelf';
import { SofaFit } from './sofa-fit';
import { useCarry } from './use-carry';
import { usePour } from './use-pour';

const pictures: Record<Item, ReactNode> = {
  chores: <BenchPicture name='chores' />,
  comet: <BenchPicture name='comet' />,
  dinner: <BenchPicture name='dinner' />,
  sofa: <Sofa className='size-full' />,
};

const results: Record<Item, ReactNode> = {
  chores: <Chores />,
  comet: <Comet />,
  dinner: <DinnerTask />,
  sofa: <SofaFit />,
};

export function PourBench({
  dressed,
  label,
  look,
  onDress,
}: {
  dressed: boolean;
  label: string;
  look: Look | undefined;
  onDress: (step: -1 | 1) => void;
}) {
  const flask = useRef<HTMLSpanElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const out = useRef<HTMLDivElement>(null);
  const pokes = useMoment('landing.poke').on;
  const { drop, phase, pours, shown, wanted, working } = usePour();

  const { handlersFor, tray } = useCarry<Item>({
    flask,
    onRelease: ({ from, landed, name, object }) => {
      if (!landed) {
        if (pours) {
          giveBack(object, from);
        }

        return;
      }

      if (pours && flask.current) {
        toss(object, flask.current, from);
      }

      drop(name);

      out.current?.scrollIntoView({
        behavior: pours ? 'smooth' : 'auto',
        block: 'nearest',
      });
    },
  });

  useEffect(() => {
    if (phase === 'brew' && flask.current) {
      jolt(flask.current);
    }
  }, [phase]);

  useLayoutEffect(() => {
    if (phase !== 'pour' || !flask.current || !card.current) {
      return;
    }

    const from = flask.current.getBoundingClientRect();
    const to = card.current.getBoundingClientRect();
    const below = to.top > from.bottom;
    const landing = below ? to.top + 24 : to.bottom - 14;
    const x = to.left + (below ? 60 : 40) - from.left - from.width * 0.93;
    const y = landing - from.top + from.height * 0.04;

    flask.current.style.setProperty('--to-x', `${x}px`);
    flask.current.style.setProperty('--to-y', `${y}px`);
  }, [phase]);

  const item = items.find(({ name }) => name === wanted);

  return (
    <div className='relative bench:flex bench:items-end bench:gap-7 bench:px-10 xl:gap-10 xl:px-14'>
      <Board className='right-0 left-auto hidden w-screen bench:block' />
      <div
        className='relative flex items-end gap-3 px-3 md:gap-8 md:px-10 bench:contents'
        data-slot='stand'
      >
        <Board className='right-0 left-auto w-screen bench:hidden' />
        <div className='relative z-20 min-w-0 flex-1'>
          <p className='mb-3 text-sm text-pretty text-muted-foreground md:mb-5 md:pl-2'>
            Drop one in the flask. These are examples.
          </p>
          <fieldset
            ref={tray}
            className='grid grid-cols-2 items-end md:grid-cols-4'
          >
            <legend className='sr-only'>Drop one in the flask</legend>
            {items.map(({ label: request, name }, index) => {
              const upper = index < 2;

              return (
                <Button
                  key={name}
                  aria-pressed={name === wanted}
                  className={cn(
                    objectButton,
                    'w-full data-held:z-30 data-held:transition-none'
                  )}
                  variant='link'
                  {...handlersFor(name)}
                >
                  <ObjectLabel
                    className='w-16 cursor-grab group-aria-pressed/button:opacity-20 group-data-held/button:cursor-grabbing group-data-held/button:opacity-100 group-data-held/button:transition-none md:w-20 xl:w-24'
                    label={request}
                    labelClassName={cn('px-1', upper && 'h-20')}
                  >
                    {pictures[name]}
                  </ObjectLabel>
                  {upper && (
                    <span
                      aria-hidden='true'
                      className='absolute inset-x-2 bottom-19 h-1 bg-shelf md:hidden'
                    />
                  )}
                </Button>
              );
            })}
          </fieldset>
        </div>
        <div className='relative z-10 w-32 shrink-0 md:w-56'>
          <Button
            aria-label='Poke the flask'
            className='-mb-2 flex h-auto w-full rounded-card p-0 md:-mb-3.5'
            onClick={({ currentTarget }) => {
              if (pokes) {
                fizz(currentTarget);
                jolt(currentTarget);
              }
            }}
            variant='link'
          >
            <PourFlask
              ref={flask}
              className='size-32 md:size-56'
              dressed={dressed}
              look={look}
              phase={phase}
            />
          </Button>
          <div className='flex h-22 flex-wrap content-start items-center justify-between pt-1.5 md:h-24 md:flex-nowrap md:pt-2.5'>
            <Button
              aria-label='Previous outfit'
              className='size-11'
              onClick={() => onDress(-1)}
              size='icon'
              variant='quiet'
            >
              <ChevronLeft aria-hidden='true' className='size-5' />
            </Button>
            <p
              aria-live='polite'
              className='order-last w-full text-center text-sm md:order-0 md:w-auto'
            >
              <span className='sr-only'>The flask wears: </span>
              {label}
            </p>
            <Button
              aria-label='Next outfit'
              className='size-11'
              onClick={() => onDress(1)}
              size='icon'
              variant='quiet'
            >
              <ChevronRight aria-hidden='true' className='size-5' />
            </Button>
          </div>
        </div>
      </div>
      <div
        ref={out}
        className='relative px-3 pt-6 md:px-10 md:pt-8 bench:w-80 bench:shrink-0 bench:p-0'
      >
        <Upright className='bench:hidden' narrow='right' />
        <Board className='bench:hidden' />
        <div className='flex h-66 max-w-85.5 items-end' ref={card}>
          <div
            data-phase={phase}
            data-slot='poured'
            className={cn(
              'w-full transition-opacity duration-base motion-reduce:transition-none',
              shown !== 'comet' && 'rounded-card border bg-card',
              working && 'opacity-0'
            )}
            inert={working}
          >
            {results[shown]}
          </div>
        </div>
        <p
          aria-live='polite'
          className='h-22 pt-3 text-sm font-medium md:h-24 md:pt-4'
        >
          {working ? item?.working : item?.done}
        </p>
      </div>
    </div>
  );
}
