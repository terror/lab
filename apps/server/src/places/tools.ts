import type { Context } from '@earendil-works/chord/context';
import {
  type ToolExecutionApi,
  defineExtension,
  section,
} from '@earendil-works/pi-durable';
import {
  arr,
  caught,
  descriptions,
  int,
  labTool,
  listing,
  obj,
  once,
  oneOf,
  opt,
  pages,
  str,
  templates,
  text,
} from '@lab/harness';
import { readDetails, travelModes } from '@lab/protocol/details';

import { categories } from './categories';
import {
  type Place,
  findRoute,
  placesAvailable,
  searchPlaces,
} from './service';

const PAGE = 100;

const PIN_LIMIT = 20;

const STOP_LIMIT = 10;

const DEFAULT_RESULTS = 8;

function line({ address, distance, hours, id, name, website }: Place) {
  return [
    `[${id}] ${name}`,
    address,
    distance === undefined ? undefined : `${Math.round(distance)} m away`,
    hours ? `hours: ${hours}` : 'hours unknown',
    website,
  ]
    .filter(Boolean)
    .join(' · ');
}

const placeSearch = labTool({
  name: 'place_search',
  callers: ['model'],
  description: descriptions.placeSearch,
  parameters: obj({
    category: opt(
      oneOf(categories, {
        description: 'The kind of place to look for around near.',
      })
    ),
    limit: opt(
      int({
        description: 'How many places to return.',
        maximum: PIN_LIMIT,
        minimum: 1,
      })
    ),
    near: opt(
      str({
        description:
          'An address, landmark or city to look around, as full as you know it.',
        maxLength: 300,
        minLength: 1,
      })
    ),
    query: opt(
      str({
        description: 'The name or address of one particular place.',
        maxLength: 300,
        minLength: 1,
      })
    ),
    radius: opt(
      int({
        description: 'How far around near to look, in meters.',
        maximum: 50_000,
        minimum: 100,
      })
    ),
  }),
  replay: 'safe',
  execute: ({ limit, ...search }, api, context) =>
    caught(async () => {
      const found = await once(api, 'places', context, () =>
        searchPlaces(
          { ...search, limit: limit ?? DEFAULT_RESULTS },
          context.abortSignal
        )
      );

      return {
        details: found,
        output: listing(found.places, {
          empty: 'No places found.',
          line,
          ...(found.near && { note: `Near ${found.near}` }),
        }),
      };
    }),
});

async function foundPlaces(
  api: ToolExecutionApi,
  ids: readonly string[],
  context: Context
) {
  return api.commit(async (tx) => {
    const found = new Map<string, Place>();

    for await (const entries of pages((cursor) =>
      tx.scanEntries({ conversationId: api.conversationId }, PAGE, cursor)
    )) {
      for (const message of entries.flatMap(({ model }) => model ?? [])) {
        if (
          message.role === 'toolResult' &&
          message.toolName === 'place_search'
        ) {
          const details = readDetails('place_search', message.details);

          for (const place of details?.places ?? []) {
            if (!found.has(place.id)) {
              found.set(place.id, place);
            }
          }
        }
      }

      if (ids.every((id) => found.has(id))) {
        break;
      }
    }

    return found;
  }, context);
}

async function choosePlaces(
  api: ToolExecutionApi,
  ids: readonly string[],
  context: Context
) {
  const found = await foundPlaces(api, ids, context);

  const missing = ids.filter((id) => !found.has(id));

  if (missing.length > 0) {
    throw new Error(`No place_search result has the id ${missing.join(', ')}.`);
  }

  return ids.flatMap((id) => found.get(id) ?? []);
}

const mapShow = labTool({
  name: 'map_show',
  callers: ['model'],
  description: descriptions.mapShow,
  parameters: obj({
    places: arr(str({ minLength: 1 }), {
      description: 'Ids from place_search, in the order to number them.',
      maxItems: PIN_LIMIT,
      minItems: 1,
    }),
  }),
  replay: 'safe',
  execute: ({ places: ids }, api, context) =>
    caught(async () => {
      const places = await choosePlaces(api, [...new Set(ids)], context);

      return {
        details: { places },
        output: text(
          `The user sees a map with these places:\n${places
            .map(({ name }, index) => `${index + 1}. ${name}`)
            .join('\n')}`
        ),
      };
    }),
});

const directions = labTool({
  name: 'directions',
  callers: ['model'],
  description: descriptions.directions,
  parameters: obj({
    mode: oneOf(travelModes, { description: 'How they travel.' }),
    places: arr(str({ minLength: 1 }), {
      description:
        'Ids from place_search, from the start to the destination, with any stops between.',
      maxItems: STOP_LIMIT,
      minItems: 2,
    }),
  }),
  replay: 'safe',
  execute: ({ mode, places: ids }, api, context) =>
    caught(async () => {
      const stops = await choosePlaces(api, ids, context);

      const { steps, ...route } = await once(api, 'route', context, () =>
        findRoute(stops, mode, context.abortSignal)
      );

      const lines = steps.map(
        ({ distance, text: step }) => `${step} (${Math.round(distance)} m)`
      );

      return {
        details: { ...route, mode, places: stops },
        output: text(
          `The user sees this route on a map: ${Math.round(route.distance)} m, about ${Math.ceil(route.duration / 60)} minutes without traffic.\n\n${lines.join('\n')}`
        ),
      };
    }),
});

export const places = defineExtension({
  name: 'lab.places',
  sections: [
    section('places', async () =>
      (await placesAvailable()) ? templates.places : undefined
    ),
  ],
  tools: [directions, mapShow, placeSearch],
});
