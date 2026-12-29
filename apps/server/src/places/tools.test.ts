import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { expect, spyOn, test } from 'bun:test';

import { signInAdmin } from '../../test/auth';
import {
  answered,
  call,
  chat,
  connectProvider,
  settle,
  toolDetails,
  toolOutputs,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { person } from '../../test/people';

const cafe = {
  address_line1: 'foo',
  address_line2: 'bar',
  distance: 12.3,
  formatted: 'foo, bar',
  lat: 1,
  lon: 2,
  name: 'foo',
  opening_hours: 'Mo-Su 8:00-22:00',
  place_id: 'aa',
  website: 'https://foo.example',
};

const area = {
  formatted: 'baz',
  lat: 3,
  lon: 4,
  place_id: 'bb',
  result_type: 'city',
};

const shown = {
  address: 'bar',
  distance: 12.3,
  hours: 'Mo-Su 8:00-22:00',
  id: '961b6dd3',
  latitude: 1,
  longitude: 2,
  name: 'foo',
  website: 'https://foo.example',
};

function url(input: string | Request | URL) {
  return new URL(input instanceof Request ? input.url : input);
}

function search(args: { category?: string; near?: string; query?: string }) {
  return toolCall('place_search', args);
}

function geoapify(respond: (request: URL) => Response) {
  return spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | Request | URL) => respond(url(input)),
      { preconnect: fetch.preconnect }
    )
  );
}

function found({ pathname }: URL) {
  return pathname === '/v2/places'
    ? Response.json({ features: [{ properties: cafe }] })
    : Response.json({ results: [area] });
}

test('the agent finds places and shows them on a map', async () => {
  const headers = await signInAdmin();

  const requests = geoapify(found);

  await connectProvider(headers, 'geoapify');

  script(
    toolCall('place_search', { category: 'catering.cafe', near: 'qux' }),
    toolCall('place_search', {
      category: 'catering.cafe',
      near: 'qux',
      radius: 500,
    }),
    toolCall('place_search', { near: 'qux', query: 'quux' }),
    toolCall('place_search', { category: 'catering.cafe', near: '3b64db95' }),
    toolCall('map_show', { places: ['961b6dd3', '961b6dd3'] }),
    toolCall('map_show', { places: ['corge'] }),
    fauxAssistantMessage('foo')
  );

  const id = await chat(headers, { content: 'foo' });

  expect({
    details: (await toolDetails(headers, id))[4],
    outputs: await toolOutputs(headers, id),
    requests: requests.mock.calls.map(([input]) =>
      decodeURIComponent(url(input).href)
    ),
  }).toEqual({
    details: { places: [shown] },
    outputs: [
      '[961b6dd3] foo · bar · 12 m away · hours: Mo-Su 8:00-22:00 · https://foo.example\n\n[Near baz]',
      '[961b6dd3] foo · bar · 12 m away · hours: Mo-Su 8:00-22:00 · https://foo.example\n\n[Near baz]',
      '[3b64db95] baz · baz · hours unknown\n\n[Near baz]',
      '[961b6dd3] foo · bar · 12 m away · hours: Mo-Su 8:00-22:00 · https://foo.example\n\n[Near baz]',
      'The user sees a map with these places:\n1. foo',
      'No place has the id corge.',
    ],
    requests: [
      'https://api.geoapify.com/v1/geocode/search?bias=countrycode:none&format=json&limit=1&text=qux&apiKey=qux',
      'https://api.geoapify.com/v2/places?bias=proximity:4,3&categories=catering.cafe&filter=place:bb&limit=8&apiKey=qux',
      'https://api.geoapify.com/v1/geocode/search?bias=countrycode:none&format=json&limit=1&text=qux&apiKey=qux',
      'https://api.geoapify.com/v2/places?bias=proximity:4,3&categories=catering.cafe&filter=circle:4,3,500&limit=8&apiKey=qux',
      'https://api.geoapify.com/v1/geocode/search?bias=countrycode:none&format=json&limit=1&text=qux&apiKey=qux',
      'https://api.geoapify.com/v1/geocode/search?bias=proximity:4,3&format=json&limit=8&text=quux&apiKey=qux',
      'https://api.geoapify.com/v2/places?bias=proximity:4,3&categories=catering.cafe&filter=place:bb&limit=8&apiKey=qux',
    ],
  });
});

test('the agent shows the way between places', async () => {
  const headers = await signInAdmin();

  const routes = [
    {
      geometry: {
        coordinates: [Array.from({ length: 1_000 }, (_, index) => [index, 0])],
      },
      properties: {
        distance: 1_200.4,
        legs: [
          {
            steps: [
              { distance: 1_200.4, instruction: { text: 'foo' } },
              { distance: 0 },
            ],
          },
        ],
        time: 601,
      },
    },
  ];

  const requests = geoapify((request) =>
    request.pathname === '/v1/routing'
      ? Response.json({ features: routes.splice(0) })
      : found(request)
  );

  await connectProvider(headers, 'geoapify');

  const way = toolCall('directions', {
    mode: 'walk',
    places: ['961b6dd3', '3b64db95'],
  });

  script(
    search({ category: 'catering.cafe', near: 'foo' }),
    search({ query: 'foo' }),
    way,
    way,
    fauxAssistantMessage('foo')
  );

  const id = await chat(headers, { content: 'foo' });

  const [, , details] = (await toolDetails(headers, id)) as {
    distance?: number;
    duration?: number;
    line?: number[][];
    mode?: string;
    places?: { name: string }[];
  }[];

  expect({
    details: {
      ...details,
      line: [details?.line?.length, details?.line?.at(-1)],
      places: details?.places?.map(({ name }) => name),
    },
    outputs: (await toolOutputs(headers, id)).slice(2),
    request: decodeURIComponent(url(requests.mock.calls[3]?.[0] ?? '').href),
  }).toEqual({
    details: {
      distance: 1_200.4,
      duration: 601,
      line: [501, [999, 0]],
      mode: 'walk',
      places: ['foo', 'baz'],
    },
    outputs: [
      'The user sees this route on a map: 1200 m, about 11 minutes without traffic.\n\nfoo (1200 m)',
      'Couldn’t find a way between those places.',
    ],
    request:
      'https://api.geoapify.com/v1/routing?mode=walk&waypoints=1,2|3,4&apiKey=qux',
  });
});

test('the agent looks around where the user says they are', async () => {
  const headers = await signInAdmin();

  const requests = geoapify(found);

  await connectProvider(headers, 'geoapify');

  script(
    toolCall('location_ask', {}, 'foo'),
    toolCall('location_ask', {}, 'bar'),
    toolCall('location_ask', {}, 'baz'),
    search({ category: 'catering.cafe', near: 'e96f71a6' }),
    fauxAssistantMessage('foo')
  );

  const id = await answered(headers, [
    ['foo', 'denied'],
    ['bar', 'quux'],
    ['baz', '{"accuracy":12.3,"latitude":5,"longitude":6}'],
  ]);

  expect({
    details: (await toolDetails(headers, id)).slice(0, 3),
    outputs: await toolOutputs(headers, id),
    requests: requests.mock.calls.map(([input]) =>
      decodeURIComponent(url(input).href)
    ),
  }).toEqual({
    details: [
      { answer: 'denied' },
      { answer: 'quux' },
      {
        place: {
          address: 'baz',
          here: true,
          id: 'e96f71a6',
          latitude: 5,
          longitude: 6,
          name: 'Your location',
        },
      },
    ],
    outputs: [
      'The user would rather not share their location.',
      'The user answered: quux',
      'The user is here, to within 13 m: [e96f71a6] baz',
      '[961b6dd3] foo · bar · 12 m away · hours: Mo-Su 8:00-22:00 · https://foo.example\n\n[Near baz]',
    ],
    requests: [
      'https://api.geoapify.com/v1/geocode/reverse?format=json&lat=5&limit=1&lon=6&apiKey=qux',
      'https://api.geoapify.com/v2/places?bias=proximity:6,5&categories=catering.cafe&filter=circle:6,5,1500&limit=8&apiKey=qux',
    ],
  });
});

test('a place search that cannot run says why', async () => {
  const headers = await signInAdmin();

  const statuses = [401, 429, 500];

  geoapify(({ searchParams }) =>
    searchParams.get('text') === 'foo'
      ? Response.json({ results: [] })
      : new Response(null, { status: statuses.shift() })
  );

  script(search({ query: 'bar' }), fauxAssistantMessage('foo'));

  const missing = await chat(headers, { content: 'foo' });

  await connectProvider(headers, 'geoapify');

  script(
    search({ query: 'bar' }),
    search({ query: 'bar' }),
    search({ query: 'bar' }),
    search({ near: 'foo', query: 'bar' }),
    search({ category: 'catering.cafe' }),
    search({ query: 'foo' }),
    fauxAssistantMessage('foo')
  );

  const failed = await chat(headers, { content: 'foo' });

  expect([
    ...(await toolOutputs(headers, missing)),
    ...(await toolOutputs(headers, failed)),
  ]).toEqual([
    "Maps aren't set up. The user can add a Geoapify key in Settings → Providers.",
    'Geoapify rejected the API key. The user can update it in Settings → Providers.',
    'Geoapify’s limit is used up for now. Try again later.',
    'Geoapify couldn’t answer (500).',
    'Couldn’t find “foo”. Try a fuller address.',
    'Give a query, or a category with near.',
    'No places found.',
  ]);
});

test('a location from before a chat was shared can’t be used in it', async () => {
  const headers = await signInAdmin();

  geoapify(found);

  await connectProvider(headers, 'geoapify');

  script(toolCall('location_ask', {}, 'foo'), fauxAssistantMessage('bar'));

  const id = await answered(headers, [
    ['foo', '{"accuracy":12.3,"latitude":5,"longitude":6}'],
  ]);

  await call(headers, 'PUT', `/conversations/${id}/people`, {
    people: [(await person()).id],
  });

  script(
    toolCall('map_show', { places: ['e96f71a6'] }),
    fauxAssistantMessage('baz')
  );

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: '@Lab foo',
  });

  await settle(id);

  expect((await toolOutputs(headers, id)).at(-1)).toBe(
    'No place has the id e96f71a6.'
  );
});
