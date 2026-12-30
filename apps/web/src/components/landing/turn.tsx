import { Dot } from '@/components/ui/dot';
import { useMoment } from '@/lib/feel/moment';
import { roll } from '@/lib/feel/motion';
import { cn } from '@/lib/utils';
import {
  type ReactNode,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
} from 'react';

import type { answerTo } from './questions';
import type { Asked } from './use-transcript';

function Words({
  from = 0,
  text,
  written,
}: {
  from?: number;
  text: string;
  written: number | undefined;
}) {
  if (written === undefined) {
    return text;
  }

  return text.split(' ').map((word, index) => (
    <span
      key={index}
      className={cn(
        'transition-opacity duration-base',
        from + index >= written && 'opacity-0'
      )}
    >
      {index > 0 && ' '}
      {word}
    </span>
  ));
}

export function Turn({
  answer: { body, lead, link, working = 'Thinking' },
  arrived = false,
  asked,
  children,
  latest = false,
  question,
  written,
}: {
  answer: ReturnType<typeof answerTo>;
  arrived?: boolean;
  asked?: Asked;
  children: ReactNode;
  latest?: boolean;
  question: string;
  written?: number;
}) {
  const id = useId();
  const turn = useRef<HTMLElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const moves = useMoment('landing.answer').on;

  const busy = written !== undefined;

  const arrive = useEffectEvent((from: DOMRect | undefined) => {
    turn.current?.scrollIntoView({
      behavior: moves ? 'smooth' : 'auto',
      block: 'start',
    });

    if (!moves || !from || !bubble.current) {
      return;
    }

    const to = bubble.current.getBoundingClientRect();
    const size = Math.min(1, from.height / to.height);

    bubble.current.animate(
      {
        transform: [
          `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${size})`,
          'none',
        ],
      },
      roll.turn
    );
  });

  useLayoutEffect(() => {
    if (!asked || !latest) {
      return;
    }

    if (!asked.typed) {
      turn.current?.focus({ preventScroll: true });
    }

    arrive(asked.from);
  }, [asked, latest]);

  return (
    <article
      ref={turn}
      aria-busy={busy}
      aria-labelledby={id}
      className={cn(
        'flex flex-col pt-18 outline-none md:pt-22',
        asked && '-scroll-mt-7 pt-13 pb-5 md:-scroll-mt-8 md:pt-16 md:pb-6'
      )}
      tabIndex={-1}
    >
      <div
        ref={bubble}
        className='max-w-5/6 origin-top-left self-end rounded-card bg-muted px-4.5 py-2.5'
      >
        <h2
          className='text-xl/7 font-medium tracking-tight wrap-anywhere'
          id={id}
        >
          {question}
        </h2>
      </div>
      <div className='relative mt-6 md:mt-7'>
        {written === 0 && (
          <p className='absolute top-1 left-0 flex items-center gap-2.5 text-muted-foreground'>
            <Dot tone='live' />
            {working}
          </p>
        )}
        <p className='text-2xl/8.5 font-semibold tracking-tight text-balance md:text-3xl/10'>
          <Words text={lead} written={written} />
        </p>
        <p className='mt-2.5 max-w-150 text-pretty'>
          <Words from={lead.split(' ').length} text={body} written={written} />
        </p>
      </div>
      <div
        data-arrived={arrived || undefined}
        data-slot='landing-demo'
        className={cn(busy && 'invisible')}
      >
        {link && (
          <a
            className='mt-1 inline-flex h-11 items-center underline underline-offset-3'
            href={link.href}
          >
            {link.text}
          </a>
        )}
        {children && <div className='mt-6'>{children}</div>}
      </div>
    </article>
  );
}
