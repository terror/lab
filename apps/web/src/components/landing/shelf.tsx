import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';

type Side = 'left' | 'right';

const narrowTurns = {
  left: 'left-0',
  right: 'right-0',
};

const wideTurns = {
  left: 'bench:right-auto bench:left-0',
  right: 'bench:right-0 bench:left-auto',
};

const line = 'pointer-events-none absolute bg-shelf';

export function Board({ className }: { className?: string }) {
  return (
    <span
      aria-hidden='true'
      className={cn(line, 'inset-x-0 bottom-21 h-1 md:bottom-23', className)}
    />
  );
}

export function Upright({
  className,
  narrow,
  wide = narrow,
}: {
  className?: string;
  narrow: Side;
  wide?: Side;
}) {
  return (
    <span
      aria-hidden='true'
      className={cn(
        line,
        '-top-22 bottom-21 w-1 md:-top-24 md:bottom-23',
        narrowTurns[narrow],
        wideTurns[wide],
        className
      )}
    />
  );
}

export function Shelf({
  children,
  className,
  narrow,
  wide,
}: {
  children: ReactNode;
  className?: string;
  narrow: Side;
  wide: Side;
}) {
  return (
    <section className='relative px-3 pt-16 md:px-10 md:pt-26 xl:px-14'>
      <Upright narrow={narrow} wide={wide} />
      <Board />
      <div
        className={cn(
          'grid items-start gap-x-16 gap-y-10 bench:flex bench:justify-between',
          className
        )}
      >
        {children}
      </div>
    </section>
  );
}

export function SharedShelf({
  children,
  wide,
}: {
  children: ReactNode;
  wide: Side;
}) {
  return (
    <div className='relative bench:px-10 bench:pt-26 xl:px-14'>
      <Upright className='hidden bench:block' narrow={wide} />
      <Board className='hidden bench:block' />
      <div className='bench:grid bench:grid-cols-2 bench:gap-x-16'>
        {children}
      </div>
    </div>
  );
}

export function Bay({
  children,
  intro,
  narrow,
}: {
  children: ReactNode;
  intro: ReactNode;
  narrow: Side;
}) {
  return (
    <section className='relative flex flex-col px-3 pt-16 md:px-10 md:pt-26 bench:static bench:px-0 bench:pt-0'>
      <Upright className='bench:hidden' narrow={narrow} />
      <Board className='bench:hidden' />
      {intro}
      <div
        className='@container mt-auto flex flex-wrap items-end gap-x-3 pt-7 md:flex-nowrap md:gap-x-4 md:pt-12'
        data-slot='stand'
      >
        {children}
      </div>
    </section>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return (
    <div
      aria-live='polite'
      className='order-first min-h-16 w-full pb-5 text-base/6 text-pretty md:order-0 md:mb-24 md:w-auto md:flex-1 md:pb-3 md:pl-2'
    >
      {children}
    </div>
  );
}
