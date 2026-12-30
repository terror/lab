import { Button } from '@/components/ui/button';
import { LiveMark } from '@/components/ui/live-mark';
import { spring } from '@/lib/feel/motion';
import { outfitFor } from '@/lib/feel/outfits';
import { sceneFor, sceneOptions } from '@/scenes/scenes';
import { m } from 'motion/react';
import {
  type ComponentProps,
  type ReactNode,
  type RefObject,
  useState,
} from 'react';

import { type Entry, GoogleButton } from './google-button';

const today = new Date();

const outfits = sceneOptions
  .filter(({ value }) => value !== 'auto')
  .flatMap(({ value }) => sceneFor(value, today)?.outfit ?? []);

export function Hero({
  busy,
  children,
  flask,
  lean,
  onDress,
  onSignIn,
  state,
}: Entry & {
  children: ReactNode;
  flask: RefObject<HTMLDivElement | null>;
  lean: number;
  onDress: () => void;
  state: ComponentProps<typeof LiveMark>['state'];
}) {
  const [outfit, setOutfit] = useState(() =>
    outfitFor({
      day: today,
      milestone: null,
      picked: false,
      scene: sceneFor('auto', today),
    })
  );

  const next =
    outfits[
      (outfits.findIndex(({ name }) => name === outfit?.name) + 1) %
        outfits.length
    ];

  return (
    <section className='mx-auto flex max-w-3xl flex-col items-center px-6 pt-14.5 pb-3 text-center md:pt-21 md:pb-8'>
      <div ref={flask}>
        <Button
          aria-label='Change what the flask is wearing'
          className='h-auto rounded-card p-0'
          onClick={() => {
            setOutfit(next);
            onDress();
          }}
          variant='link'
        >
          <m.span
            animate={{ rotate: lean }}
            className='flex origin-bottom'
            transition={spring.lively}
          >
            <LiveMark
              className='size-16 md:size-24'
              outfit={outfit}
              state={state}
            />
          </m.span>
        </Button>
      </div>
      <h1 className='mt-4.5 text-3xl/9 font-semibold tracking-tight text-balance md:mt-6 md:text-6xl/16'>
        A private assistant for family and friends
      </h1>
      <p className='mt-3 mb-5.5 max-w-140 text-lg/7 text-balance md:mt-4.5 md:mb-7 md:text-xl/7.5'>
        Ask it questions, have it build small apps, or let it keep watch for
        you.
      </p>
      <GoogleButton busy={busy} onSignIn={onSignIn} />
      <div className='mt-3 min-h-10 text-sm text-balance md:mt-3.5 md:min-h-5'>
        {children || (
          <p className='text-muted-foreground'>
            Invite-only. If your account isn’t invited, ask the admin for an
            invite.
          </p>
        )}
      </div>
    </section>
  );
}
