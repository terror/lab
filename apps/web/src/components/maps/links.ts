import type { ToolDetails } from '@lab/protocol/details';

export type Place = ToolDetails<'map_show'>['places'][number];

function link(base: string, parameters: Record<string, string>) {
  return `${base}?${new URLSearchParams(parameters)}`;
}

export function mapLinks({ address, latitude, longitude, name }: Place) {
  const point = `${latitude},${longitude}`;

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
