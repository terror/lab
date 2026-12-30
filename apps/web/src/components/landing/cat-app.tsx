import { BenchPicture } from '@/components/ui/bench-picture';
import { Button } from '@/components/ui/button';
import { useMoment } from '@/lib/feel/moment';
import { cn } from '@/lib/utils';
import { useEffect, useRef, useState } from 'react';

import { hop } from './nudges';

const LAG_MS = 220;

type Screen = 'phone' | 'tablet';

const screens: {
  height: string;
  name: Screen;
  title: string;
  width: string;
}[] = [
  {
    height: 'min-h-58 md:min-h-74',
    name: 'phone',
    title: 'Your phone',
    width: 'flex-6 md:flex-5',
  },
  {
    height: 'min-h-49 md:min-h-58',
    name: 'tablet',
    title: 'Kitchen tablet',
    width: 'flex-7 md:flex-9',
  },
];

export function CatApp() {
  const shelf = useRef<HTMLDivElement>(null);
  const syncs = useMoment('landing.feed').on;
  const [fed, setFed] = useState(false);
  const [behind, setBehind] = useState<Screen>();

  useEffect(() => {
    if (!behind) {
      return undefined;
    }

    const timer = window.setTimeout(() => {
      setBehind(undefined);

      for (const cat of shelf.current?.querySelectorAll(
        '[data-part="object"]'
      ) ?? []) {
        hop(cat);
      }
    }, LAG_MS);

    return () => window.clearTimeout(timer);
  }, [behind]);

  return (
    <div
      ref={shelf}
      className='flex w-full max-w-130 items-end gap-3.5 md:gap-8'
    >
      {screens.map(({ height, name, title, width }) => {
        const asleep = behind === name ? !fed : fed;

        return (
          <div key={name} className={cn('min-w-0', width)}>
            <div
              className={cn(
                'flex flex-col items-center justify-end gap-3 rounded-t-3xl border-4 border-b-0 border-shelf bg-card p-2 pt-3 pb-3 md:gap-4 md:p-5',
                height
              )}
            >
              <p className='text-center text-sm font-medium text-balance md:text-base/6'>
                {asleep ? 'Biscuit is fed' : 'Biscuit is hungry'}
              </p>
              <span className='block w-20 md:w-24' data-part='object'>
                <BenchPicture name={asleep ? 'asleep' : 'cat'} />
              </span>
              <Button
                aria-label={`${asleep ? 'Undo' : 'Feed'} on ${title.toLowerCase()}`}
                className='h-11 w-full max-w-40 text-base'
                onClick={() => {
                  setFed(!asleep);
                  setBehind(
                    syncs
                      ? screens.find((screen) => screen.name !== name)?.name
                      : undefined
                  );
                }}
                variant='secondary'
              >
                {asleep ? 'Undo' : 'Feed'}
              </Button>
            </div>
            <p className='h-22 pt-3 text-center text-sm text-muted-foreground md:h-24 md:pt-4'>
              {title}
            </p>
          </div>
        );
      })}
    </div>
  );
}
