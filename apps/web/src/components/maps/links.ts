import type { ToolDetails, TravelMode } from '@lab/protocol/details';

export type Route = Omit<ToolDetails<'directions'>, 'places'>;

export type Place = ToolDetails<'map_show'>['places'][number];

const modes: Record<TravelMode, { apple: string; google: string }> = {
  bicycle: { apple: 'cycling', google: 'bicycling' },
  drive: { apple: 'driving', google: 'driving' },
  walk: { apple: 'walking', google: 'walking' },
};

function link(base: string, parameters: Record<string, string> | string[][]) {
  return `${base}?${new URLSearchParams(parameters)}`;
}

function pointOf({ latitude, longitude }: Place) {
  return `${latitude},${longitude}`;
}

export function mapLinks(place: Place) {
  const { address, name } = place;

  const point = pointOf(place);

  return [
    {
      href: link('https://maps.apple.com/place', { coordinate: point, name }),
      name: 'Apple Maps',
    },
    {
      href: link('https://www.google.com/maps/search/', {
        api: '1',
        query: `${name}, ${address}`,
      }),
      name: 'Google Maps',
    },
    {
      href: link('https://waze.com/ul', { ll: point, navigate: 'yes' }),
      name: 'Waze',
    },
  ];
}

export function routeLinks(places: readonly Place[], mode: TravelMode) {
  const points = places.map(pointOf);

  const [source = '', ...rest] = points;

  const here = places[0]?.here === true;

  const destination = rest.at(-1) ?? source;

  const stops = rest.slice(0, -1);

  const links = [
    {
      href: link('https://maps.apple.com/directions', [
        ...(here ? [] : [['source', source]]),
        ...stops.map((stop) => ['waypoint', stop]),
        ['destination', destination],
        ['mode', modes[mode].apple],
      ]),
      name: 'Apple Maps',
    },
    {
      href: link('https://www.google.com/maps/dir/', {
        api: '1',
        destination,
        ...(!here && { origin: source }),
        travelmode: modes[mode].google,
        ...(stops.length > 0 && { waypoints: stops.join('|') }),
      }),
      name: 'Google Maps',
    },
  ];

  if (mode !== 'drive' || stops.length > 0) {
    return links;
  }

  return [
    ...links,
    {
      href: link('https://waze.com/ul', { ll: destination, navigate: 'yes' }),
      name: 'Waze',
    },
  ];
}
