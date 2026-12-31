import {
  type LabPlace,
  labPlaceSchema,
  opensInPanel,
} from '@lab/protocol/extension';

export function placeFrom(data: unknown, server: string): LabPlace | undefined {
  const place = labPlaceSchema.safeParse(data).data;

  if (!place) {
    return undefined;
  }

  const url = URL.parse(place.path, server);

  return url?.origin === server && opensInPanel(url.pathname)
    ? { dark: place.dark, path: `${url.pathname}${url.search}${url.hash}` }
    : undefined;
}
