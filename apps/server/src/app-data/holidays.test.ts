import { expect, test } from 'bun:test';

import { artifactChat, call } from '../../test/client';
import { stubFetch } from '../../test/fetch';
import { person } from '../../test/people';

function holiday(name: string, counties: string[] | null, type = 'Public') {
  return {
    counties,
    date: '2026-01-01',
    localName: name,
    name,
    types: [type],
  };
}

function shown(name: string, regions: string[]) {
  return { date: '2026-01-01', localName: name, name, regions };
}

test('an app reads the public holidays of a country or one of its regions', async () => {
  const { headers } = await person();

  const id = await artifactChat(headers);

  const asked: string[] = [];

  stubFetch(({ href }) => {
    asked.push(href);

    return Response.json([
      holiday('foo', null),
      holiday('bar', ['AA-B']),
      holiday('baz', ['AA-C']),
      holiday('qux', null, 'Bank'),
    ]);
  });

  const read = async (region: string) =>
    (
      await call(
        headers,
        'GET',
        `/conversations/${id}/artifacts/bar/holidays?country=AA&year=2026${region}`
      )
    ).body;

  expect({
    all: await read(''),
    region: await read('&region=AA-B'),
    asked,
  }).toEqual({
    all: [shown('foo', []), shown('bar', ['AA-B']), shown('baz', ['AA-C'])],
    asked: ['https://date.nager.at/api/v3/PublicHolidays/2026/AA'],
    region: [shown('foo', []), shown('bar', ['AA-B'])],
  });
});
