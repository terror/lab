import { Card } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { IconButton } from '@/components/ui/icon-button';
import { Skeleton } from '@/components/ui/skeleton';
import { useInView } from '@/lib/in-view';
import { CatchBoundary } from '@tanstack/react-router';
import { Navigation } from 'lucide-react';
import { Suspense, lazy, useCallback, useState } from 'react';

import { type Place, mapLinks } from './links';

const MapCanvas = lazy(async () => {
  const { MapCanvas: component } = await import('./map-canvas');

  return { default: component };
});

const credits = [
  { href: 'https://openfreemap.org', name: 'OpenFreeMap' },
  { href: 'https://www.openmaptiles.org', name: '© OpenMapTiles' },
  { href: 'https://www.openstreetmap.org/copyright', name: '© OpenStreetMap' },
  { href: 'https://www.geoapify.com', name: 'Powered by Geoapify' },
];

function Credits() {
  return (
    <p className='flex flex-wrap gap-x-2 px-4 pb-3 text-xs text-muted-foreground'>
      {credits.map(({ href, name }) => (
        <a
          key={name}
          className='underline-offset-4 hover:underline'
          href={href}
          rel='noreferrer'
          target='_blank'
        >
          {name}
        </a>
      ))}
    </p>
  );
}

function OpenIn({ place }: { place: Place }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          label={`Open ${place.name} in maps`}
          size='icon-sm'
          tip='Open in maps'
        >
          <Navigation aria-hidden='true' />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end'>
        {mapLinks(place).map(({ href, name }) => (
          <DropdownMenuItem key={name} asChild>
            <a href={href} rel='noreferrer' target='_blank'>
              {name}
            </a>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Picture({ places }: { places: readonly Place[] }) {
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);
  const [failed, setFailed] = useState(false);

  const seen = useInView(frame, false);

  const fail = useCallback(() => setFailed(true), []);

  if (failed) {
    return null;
  }

  const waiting = <Skeleton className='size-full rounded-none' />;

  return (
    <div ref={setFrame} className='h-64'>
      {seen ? (
        <CatchBoundary
          errorComponent={() => null}
          getResetKey={() => 'map'}
          onCatch={fail}
        >
          <Suspense fallback={waiting}>
            <MapCanvas onFail={fail} places={places} />
          </Suspense>
        </CatchBoundary>
      ) : (
        waiting
      )}
    </div>
  );
}

export function PlaceMap({ places }: { places: readonly Place[] }) {
  return (
    <Card className='gap-0 overflow-hidden p-0' variant='inset'>
      <Picture places={places} />
      <ol className='flex flex-col py-1 text-sm'>
        {places.map((place, index) => (
          <li key={place.id} className='flex items-center gap-3 px-4 py-1.5'>
            <span
              aria-hidden='true'
              className='w-4 shrink-0 text-right text-muted-foreground tabular-nums'
            >
              {index + 1}
            </span>
            <span className='flex min-w-0 flex-1 flex-col'>
              <span className='truncate font-medium'>{place.name}</span>
              <span className='truncate text-xs text-muted-foreground'>
                {place.address}
              </span>
            </span>
            <OpenIn place={place} />
          </li>
        ))}
      </ol>
      <Credits />
    </Card>
  );
}
