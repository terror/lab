import { Button } from '@/components/ui/button';
import { Dot } from '@/components/ui/dot';
import { cn } from '@/lib/utils';
import { assertNever } from '@lab/protocol/assert';
import { ChevronRight, Menu, X } from 'lucide-react';
import { useState } from 'react';

import { type Line, type Mark, type Status, storyOf, verdictOf } from './story';
import type { TraceTurn } from './turns';

export const rowClass =
  'h-auto min-h-9 w-full justify-start gap-2 rounded-control px-3 py-2 text-left font-normal focus-ring-inset active:not-aria-[haspopup]:translate-y-0 pointer-coarse:min-h-11';

const BEND_ABOVE = 14;

const BEND_BELOW = 10;

const STOP = 23;

const TRACK_STOP = 4;

function Stop({ mark }: { mark: Mark }) {
  switch (mark) {
    case 'broken':
    case 'failed':
      return (
        <X
          aria-hidden='true'
          className={cn(
            'size-4',
            mark === 'broken' ? 'text-destructive' : 'text-muted-foreground'
          )}
          strokeWidth={2.5}
        />
      );
    case 'live':
      return (
        <Dot className='size-2.25 motion-safe:animate-pulse' tone='live' />
      );
    case 'several':
      return <Menu aria-hidden='true' className='size-3.5' strokeWidth={2.5} />;
    case 'done':
    case 'reply':
      return (
        <Dot
          className={mark === 'reply' ? 'size-3' : 'size-2.25'}
          tone='step'
        />
      );
    default:
      return assertNever(mark);
  }
}

function solid(mark: Mark) {
  return mark === 'done' || mark === 'live' || mark === 'reply';
}

function Track({ length, mark }: { length: number; mark: Mark }) {
  const end = `${length * 100}%`;

  const broken = mark === 'broken';

  return (
    <span aria-hidden='true' className='pointer-events-none'>
      <span className='absolute top-0 left-4 h-3 w-3 rounded-bl-lg border-b-2 border-l-2 border-rail' />
      <span className='absolute top-2.5 right-6 left-7 h-0.5'>
        <span
          className='absolute inset-y-0 left-0 origin-left bg-rail transition-all duration-slow motion-safe:starting:scale-x-0'
          style={{ width: broken ? `calc(${end} - 1.25rem)` : end }}
        />
        {broken && (
          <span
            className='absolute inset-y-0 w-1 bg-rail'
            style={{ left: `calc(${end} - 1rem)` }}
          />
        )}
        <span
          className='absolute top-1/2 flex size-4 -translate-1/2 items-center justify-center'
          style={{ left: end }}
        >
          <Stop mark={mark} />
        </span>
      </span>
    </span>
  );
}

function Rail({
  line: { detour = false, track },
  next,
  previous,
}: {
  line: Line;
  next?: Line;
  previous?: Line;
}) {
  const turned = previous && (previous.detour ?? false) !== detour;

  const turning = next && (next.detour ?? false) !== detour;

  const stop = track === undefined ? STOP : TRACK_STOP;

  const top = turned ? BEND_BELOW : 0;

  const from = previous ? top : stop;

  return (
    <span aria-hidden='true' className='pointer-events-none'>
      <span
        className={cn('absolute w-0.5 bg-rail', detour ? 'left-8' : 'left-4')}
        style={
          next
            ? { bottom: turning ? BEND_ABOVE : 0, top: from }
            : { height: stop - from, top: from }
        }
      />
      {turned && (
        <svg
          className={cn(
            'absolute left-4 h-6 w-4.5 fill-none stroke-rail stroke-2',
            !detour && '-scale-x-100'
          )}
          style={{ top: -BEND_ABOVE }}
          viewBox='0 0 18 24'
        >
          <path d='M1 0C1 14 17 10 17 24' />
        </svg>
      )}
    </span>
  );
}

function LineRow({
  line,
  next,
  onStep,
  previous,
}: {
  line: Line;
  next?: Line;
  onStep: (key: string) => void;
  previous?: Line;
}) {
  const [open, setOpen] = useState(false);

  const { detour, lines, mark, note, step, time, title, track } = line;

  const folds = lines.length > 0;

  const press = () => {
    if (step === undefined) {
      setOpen(!open);
    } else {
      onStep(step);
    }
  };

  return (
    <li className='relative'>
      <Button
        aria-expanded={folds ? open : undefined}
        className={cn(
          rowClass,
          'group/line min-h-11 items-start py-3 pl-10 disabled:opacity-100 aria-expanded:bg-transparent aria-expanded:hover:bg-muted',
          detour && 'pl-14',
          track !== undefined && 'pt-5.5'
        )}
        disabled={!folds && step === undefined}
        onClick={press}
        variant='ghost'
      >
        <span className='min-w-0 flex-1'>
          <span className='flex items-center gap-1.5'>
            <span className='truncate'>{title}</span>
            {folds && (
              <ChevronRight
                aria-hidden='true'
                className={cn(
                  'size-3.5 text-muted-foreground transition-transform',
                  open && 'rotate-90'
                )}
              />
            )}
            {time && (
              <span className='ml-auto pl-1.5 text-xs text-muted-foreground tabular-nums'>
                {time}
              </span>
            )}
          </span>
          {note && (
            <span
              className={cn(
                'text-xs/relaxed text-muted-foreground',
                mark === 'reply'
                  ? 'line-clamp-2 whitespace-normal'
                  : 'block truncate',
                mark === 'broken' && 'text-destructive'
              )}
            >
              {note}
            </span>
          )}
        </span>
      </Button>
      <Rail line={line} next={next} previous={previous} />
      {track === undefined ? (
        <span
          aria-hidden='true'
          className={cn(
            'pointer-events-none absolute top-5.75 flex size-4 -translate-y-1/2 items-center justify-center',
            detour ? 'left-6.25' : 'left-2.25',
            !solid(mark) && 'h-5 bg-popover'
          )}
        >
          <Stop mark={mark} />
        </span>
      ) : (
        <Track length={track} mark={mark} />
      )}
      {open && (
        <Path
          className={cn(
            'animate-in duration-base fade-in',
            detour ? 'ml-10' : 'ml-6'
          )}
          lines={lines}
          onStep={onStep}
        />
      )}
    </li>
  );
}

function Path({
  className,
  lines,
  onStep,
}: {
  className?: string;
  lines: readonly Line[];
  onStep: (key: string) => void;
}) {
  return (
    <ol className={className}>
      {lines.map((line, index) => (
        <LineRow
          key={line.key}
          line={line}
          next={lines[index + 1]}
          onStep={onStep}
          previous={lines[index - 1]}
        />
      ))}
    </ol>
  );
}

export function StoryView({
  onAll,
  onStep,
  status,
  steps,
  turn,
}: {
  onAll: () => void;
  onStep: (key: string) => void;
  status: Status;
  steps: string;
  turn: TraceTurn;
}) {
  const { red, text, time } = verdictOf(turn, status);

  return (
    <>
      <h2
        className={cn(
          'mx-3 text-lg/relaxed font-medium text-pretty',
          red && 'text-destructive'
        )}
      >
        {text}
      </h2>
      {time && (
        <p className='mx-3 text-xs text-muted-foreground tabular-nums'>
          {time}
        </p>
      )}
      <Path className='mt-4' lines={storyOf(turn, status)} onStep={onStep} />
      <Button
        className='mt-2 px-3 text-muted-foreground pointer-coarse:min-h-11'
        onClick={onAll}
        size='sm'
        variant='ghost'
      >
        {steps}
      </Button>
    </>
  );
}
