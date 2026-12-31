import type { Context } from '@earendil-works/chord/context';
import {
  type ToolExecutionApi,
  defineExtension,
  section,
} from '@earendil-works/pi-durable';
import {
  arr,
  caught,
  failure,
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
  waitForAnswer,
  waitingTool,
} from '@lab/harness';
import {
  DENIED,
  type StoredDetails,
  readDetails,
  travelModes,
} from '@lab/protocol/details';
import { positionSchema } from '@lab/protocol/schemas';

import { workspaceOf } from '../core/workspaces';
import { categories } from './categories';
import {
  type Place,
  findRoute,
  placeAt,
  placesAvailable,
  requireMaps,
  searchPlaces,
} from './service';

const PAGE = 100;

const PIN_LIMIT = 20;

const STOP_LIMIT = 10;

const DEFAULT_RESULTS = 8;

const PLACE_ID = /^[0-9a-f]{8}$/;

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
          'An address, landmark or city to look around, as full as you know it, or the id of a place you already have.',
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
      const { near } = search;

      const known =
        near !== undefined && PLACE_ID.test(near)
          ? (await foundPlaces(api, [near], context)).get(near)
          : undefined;

      const found = await once(api, 'places', context, () =>
        searchPlaces(
          api.conversationId,
          { ...search, limit: limit ?? DEFAULT_RESULTS },
          known,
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

function placesIn(name: 'location_ask' | 'place_search', details: unknown) {
  if (name === 'location_ask') {
    return [readDetails(name, details)?.place ?? []].flat();
  }

  return readDetails(name, details)?.places ?? [];
}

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
          (message.toolName === 'location_ask' ||
            message.toolName === 'place_search')
        ) {
          for (const place of placesIn(message.toolName, message.details)) {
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
    throw new Error(`No place has the id ${missing.join(', ')}.`);
  }

  return ids.flatMap((id) => found.get(id) ?? []);
}

const mapShow = labTool({
  name: 'map_show',
  callers: ['model'],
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
      await requireMaps(api.conversationId);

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
  parameters: obj({
    mode: oneOf(travelModes, { description: 'How they travel.' }),
    places: arr(str({ minLength: 1 }), {
      description:
        'Ids from place_search or location_ask, from the start to the destination, with any stops between.',
      maxItems: STOP_LIMIT,
      minItems: 2,
    }),
  }),
  replay: 'safe',
  execute: ({ mode, places: ids }, api, context) =>
    caught(async () => {
      await requireMaps(api.conversationId);

      const stops = await choosePlaces(api, ids, context);

      const { steps, ...route } = await once(api, 'route', context, () =>
        findRoute(api.conversationId, stops, mode, context.abortSignal)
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

function readPosition(answer: string) {
  if (!answer.startsWith('{')) {
    return undefined;
  }

  return positionSchema.parse(JSON.parse(answer));
}

const locationAsk = waitingTool({
  name: 'location_ask',
  parameters: obj({}),
  execute: (_, api, context) =>
    caught<StoredDetails<'location_ask'>>(async () => {
      await once(api, 'ready', context, async () => {
        await requireMaps(api.conversationId);

        return true;
      });

      const answer = await waitForAnswer(api, context, {});

      if (answer === undefined) {
        return failure('Unable to ask the user.');
      }

      if (answer === DENIED) {
        return {
          details: { answer },
          output: text('The user would rather not share their location.'),
        };
      }

      const position = readPosition(answer);

      if (!position) {
        return {
          details: { answer },
          output: text(`The user answered: ${answer}`),
        };
      }

      const here = await once(api, 'place', context, () =>
        placeAt(api.conversationId, position, context.abortSignal)
      );

      return {
        details: { place: here },
        output: text(
          `The user is here, to within ${Math.ceil(position.accuracy)} m: [${here.id}] ${here.address} (${position.latitude.toFixed(2)}, ${position.longitude.toFixed(2)})`
        ),
      };
    }),
});

export const location = defineExtension({
  name: 'lab.location',
  sections: [
    section('location', async ({ conversationId }) =>
      (await placesAvailable(await workspaceOf(conversationId)))
        ? templates.location
        : undefined
    ),
  ],
  tools: [locationAsk],
});

export const places = defineExtension({
  name: 'lab.places',
  sections: [
    section('places', async ({ conversationId }) =>
      (await placesAvailable(await workspaceOf(conversationId)))
        ? templates.places
        : templates.missing({
            ability: 'look up places, show maps or give directions',
            key: 'a Geoapify key',
          })
    ),
  ],
  tools: [directions, mapShow, placeSearch],
});
