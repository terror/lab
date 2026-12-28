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
import { Bike, CarFront, Footprints, Navigation } from 'lucide-react';
import { Suspense, lazy, useCallback, useState } from 'react';

import { type Place, type Route, mapLinks, routeLinks } from './links';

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

function OpenIn({
  links,
  name: target,
}: {
  links: ReturnType<typeof mapLinks>;
  name: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          label={`Open ${target} in maps`}
          size='icon-sm'
          tip='Open in maps'
        >
          <Navigation aria-hidden='true' />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end'>
        {links.map(({ href, name }) => (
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

const travel = {
  bicycle: { icon: Bike, label: 'By bike' },
  drive: { icon: CarFront, label: 'By car' },
  walk: { icon: Footprints, label: 'On foot' },
};

function travelTime(seconds: number) {
  const minutes = Math.ceil(seconds / 60);

  return minutes < 60
    ? `${minutes} min`
    : `${Math.floor(minutes / 60)} hr ${minutes % 60} min`;
}

function travelDistance(meters: number) {
  return meters < 1_000
    ? `${Math.round(meters)} m`
    : `${(meters / 1_000).toFixed(1)} km`;
}

function Summary({
  places,
  route: { distance, duration, mode },
}: {
  places: readonly Place[];
  route: Route;
}) {
  const { icon: Icon, label } = travel[mode];

  return (
    <div className='flex items-center gap-3 border-b px-4 py-2 text-sm'>
      <Icon aria-hidden='true' className='size-4 shrink-0' />
      <span className='flex-1'>
        <span className='font-medium'>{travelTime(duration)}</span>
        <span className='text-muted-foreground'>
          {` · ${travelDistance(distance)} · ${label}`}
        </span>
      </span>
      <OpenIn links={routeLinks(places, mode)} name='the route' />
    </div>
  );
}

type Shown = { places: readonly Place[]; route?: Route };

function Picture({ places, route }: Shown) {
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
            <MapCanvas onFail={fail} places={places} route={route} />
          </Suspense>
        </CatchBoundary>
      ) : (
        waiting
      )}
    </div>
  );
}

export function PlaceMap({ places, route }: Shown) {
  return (
    <Card className='gap-0 overflow-hidden p-0' variant='inset'>
      <Picture places={places} route={route} />
      {route && <Summary places={places} route={route} />}
      <ol className='flex flex-col py-1 text-sm'>
        {places.map((place, index) => (
          <li
            key={`${place.id}-${index}`}
            className='flex items-center gap-3 px-4 py-1.5'
          >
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
            <OpenIn links={mapLinks(place)} name={place.name} />
          </li>
        ))}
      </ol>
      <Credits />
    </Card>
  );
}
