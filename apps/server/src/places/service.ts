import type { ConversationId } from '@earendil-works/pi-durable';
import type { ToolDetails, TravelMode } from '@lab/protocol/details';
import type { Position } from '@lab/protocol/schemas';
import { createHash } from 'node:crypto';
import { z } from 'zod';

import { apiKey } from '../core/credentials';
import { checkKey, within } from '../core/requests';
import { workspaceOf } from '../core/workspaces';
import type { Category } from './categories';

export const placeProviders = [{ id: 'geoapify', name: 'Geoapify' }];

const GEOAPIFY_URL = 'https://api.geoapify.com';

const RADIUS = 1_500;

const LINE_POINTS = 500;

const NOT_CONFIGURED =
  "Maps aren't set up. The user can add a Geoapify key in Settings → Providers.";

export type Place = ToolDetails<'place_search'>['places'][number];

const areas = new Set([
  'city',
  'country',
  'county',
  'district',
  'postcode',
  'state',
  'suburb',
]);

const resultSchema = z.object({
  address_line1: z.string().optional(),
  address_line2: z.string().optional(),
  distance: z.number().optional(),
  formatted: z.string(),
  lat: z.number(),
  lon: z.number(),
  name: z.string().optional(),
  opening_hours: z.string().optional(),
  place_id: z.string(),
  result_type: z.string().optional(),
  website: z.string().optional(),
});

type Result = z.infer<typeof resultSchema>;

const geocodedSchema = z.object({ results: z.array(resultSchema) });

const placesSchema = z.object({
  features: z.array(z.object({ properties: resultSchema })),
});

const routeSchema = z.object({
  features: z.array(
    z.object({
      geometry: z.object({
        coordinates: z.array(z.array(z.array(z.number()))),
      }),
      properties: z.object({
        distance: z.number(),
        legs: z.array(
          z.object({
            steps: z.array(
              z.object({
                distance: z.number(),
                instruction: z.object({ text: z.string() }).optional(),
              })
            ),
          })
        ),
        time: z.number(),
      }),
    })
  ),
});

function placeId(id: string) {
  return createHash('sha256').update(id).digest('hex').slice(0, 8);
}

function areaOf({ place_id: id, result_type: type }: Result) {
  return type !== undefined && areas.has(type) ? id : undefined;
}

function place(result: Result): Place {
  const {
    address_line1: title,
    address_line2: address,
    distance,
    formatted,
    lat,
    lon,
    name,
    opening_hours: hours,
    place_id: id,
    website,
  } = result;

  const area = areaOf(result);

  return {
    address: address ?? formatted,
    id: placeId(id),
    latitude: lat,
    longitude: lon,
    name: name ?? title ?? formatted,
    ...(area !== undefined && { area }),
    ...(distance !== undefined && { distance }),
    ...(hours !== undefined && { hours }),
    ...(website !== undefined && { website }),
  };
}

export async function requireMaps(conversationId: ConversationId) {
  const key = await apiKey(await workspaceOf(conversationId), 'geoapify');

  if (!key) {
    throw new Error(NOT_CONFIGURED);
  }

  return key;
}

async function geoapify(
  conversationId: ConversationId,
  path: string,
  parameters: Record<string, string>,
  signal: AbortSignal | undefined
): Promise<unknown> {
  const key = await requireMaps(conversationId);

  const query = new URLSearchParams({ ...parameters, apiKey: key });

  const response = await fetch(`${GEOAPIFY_URL}${path}?${query.toString()}`, {
    signal: within(20_000, signal),
  });

  checkKey(response, 'Geoapify');

  if (response.status === 429) {
    throw new Error('Geoapify’s limit is used up for now. Try again later.');
  }

  if (!response.ok) {
    throw new Error(`Geoapify couldn’t answer (${response.status}).`);
  }

  return response.json();
}

async function geocode(
  conversationId: ConversationId,
  text: string,
  limit: number,
  around: Around | undefined,
  signal: AbortSignal | undefined
) {
  const { results } = geocodedSchema.parse(
    await geoapify(
      conversationId,
      '/v1/geocode/search',
      {
        bias: around
          ? `proximity:${around.longitude},${around.latitude}`
          : 'countrycode:none',
        format: 'json',
        limit: String(limit),
        text,
      },
      signal
    )
  );

  return results;
}

async function nearby(
  conversationId: ConversationId,
  category: Category,
  around: Around,
  { limit, radius }: { limit: number; radius?: number },
  signal: AbortSignal | undefined
) {
  const point = `${around.longitude},${around.latitude}`;

  const { features } = placesSchema.parse(
    await geoapify(
      conversationId,
      '/v2/places',
      {
        bias: `proximity:${point}`,
        categories: category,
        filter:
          radius === undefined && around.kind === 'area'
            ? `place:${around.placeId}`
            : `circle:${point},${radius ?? RADIUS}`,
        limit: String(limit),
      },
      signal
    )
  );

  return features.map(({ properties }) => properties);
}

export async function placesAvailable(workspaceId: number) {
  return (await apiKey(workspaceId, 'geoapify')) !== undefined;
}

export type PlaceQuery = {
  category?: Category;
  limit: number;
  near?: string;
  query?: string;
  radius?: number;
};

type Around = Pick<Place, 'address' | 'latitude' | 'longitude'> &
  ({ kind: 'area'; placeId: string } | { kind: 'point' });

function aroundPlace({
  address,
  area,
  latitude,
  longitude,
}: Omit<Place, 'id' | 'name'>): Around {
  const center = { address, latitude, longitude };

  return area === undefined
    ? { ...center, kind: 'point' }
    : { ...center, kind: 'area', placeId: area };
}

export async function placeAt(
  conversationId: ConversationId,
  { latitude, longitude }: Position,
  signal: AbortSignal | undefined
): Promise<Place> {
  const { results } = geocodedSchema.parse(
    await geoapify(
      conversationId,
      '/v1/geocode/reverse',
      {
        format: 'json',
        lat: String(latitude),
        limit: '1',
        lon: String(longitude),
      },
      signal
    )
  );

  return {
    address: results[0]?.formatted ?? `${latitude}, ${longitude}`,
    here: true,
    id: placeId(`${latitude},${longitude}`),
    latitude,
    longitude,
    name: 'Your location',
  };
}

async function locate(
  conversationId: ConversationId,
  near: string,
  signal: AbortSignal | undefined
) {
  const [found] = await geocode(conversationId, near, 1, undefined, signal);

  if (!found) {
    throw new Error(`Couldn’t find “${near}”. Try a fuller address.`);
  }

  return aroundPlace({
    address: found.formatted,
    area: areaOf(found),
    latitude: found.lat,
    longitude: found.lon,
  });
}

async function find(
  conversationId: ConversationId,
  { category, limit, query, radius }: PlaceQuery,
  around: Around | undefined,
  signal: AbortSignal | undefined
) {
  if (query) {
    return geocode(conversationId, query, limit, around, signal);
  }

  if (category && around) {
    return nearby(conversationId, category, around, { limit, radius }, signal);
  }

  throw new Error('Give a query, or a category with near.');
}

async function searchedAround(
  conversationId: ConversationId,
  near: string | undefined,
  known: Place | undefined,
  signal: AbortSignal | undefined
) {
  if (known) {
    return aroundPlace(known);
  }

  return near ? locate(conversationId, near, signal) : undefined;
}

export async function searchPlaces(
  conversationId: ConversationId,
  search: PlaceQuery,
  known: Place | undefined,
  signal: AbortSignal | undefined
) {
  const around = await searchedAround(
    conversationId,
    search.near,
    known,
    signal
  );

  const results = await find(conversationId, search, around, signal);

  return {
    count: results.length,
    places: results.map(place),
    ...(around && { near: around.address }),
  };
}

function thinned(line: readonly number[][]) {
  const stride = Math.ceil(line.length / LINE_POINTS);

  return line.filter(
    (_, index) => index % stride === 0 || index === line.length - 1
  );
}

export async function findRoute(
  conversationId: ConversationId,
  places: readonly Place[],
  mode: TravelMode,
  signal: AbortSignal | undefined
) {
  const { features } = routeSchema.parse(
    await geoapify(
      conversationId,
      '/v1/routing',
      {
        mode,
        waypoints: places
          .map(({ latitude, longitude }) => `${latitude},${longitude}`)
          .join('|'),
      },
      signal
    )
  );

  const [route] = features;

  if (!route) {
    throw new Error('Couldn’t find a way between those places.');
  }

  const { geometry, properties } = route;

  return {
    distance: properties.distance,
    duration: properties.time,
    line: thinned(geometry.coordinates.flat()),
    steps: properties.legs.flatMap(({ steps }) =>
      steps.flatMap(({ distance, instruction }) =>
        instruction ? [{ distance, text: instruction.text }] : []
      )
    ),
  };
}
