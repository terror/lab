import { expect, spyOn, test } from 'bun:test';

import { artifactChat, call } from '../../test/client';
import { person } from '../../test/people';

function daysAgo(days: number) {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
}

test('an app reads the latest rates, and their history when it asks for days', async () => {
  const { headers } = await person();

  const id = await artifactChat(headers);

  const [old, recent] = [daysAgo(6), daysAgo(2)];

  const asked: string[] = [];

  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | Request | URL) => {
        asked.push(input instanceof Request ? input.url : String(input));

        return Response.json({
          rates: { [recent]: { BAR: 2 }, [old]: { BAR: 1 } },
        });
      },
      { preconnect: fetch.preconnect }
    )
  );

  const read = (days: number) =>
    call(
      headers,
      'GET',
      `/conversations/${id}/artifacts/bar/rates?base=FOO&days=${days}&to=BAR,BAZ`
    );

  expect({ latest: await read(0), recent: await read(4), asked }).toEqual({
    asked: [7, 11].map(
      (days) =>
        `https://api.frankfurter.dev/v1/${daysAgo(days)}..?base=FOO&symbols=BAR%2CBAZ`
    ),
    latest: {
      body: { date: recent, history: [], rates: { BAR: 2 } },
      status: 200,
    },
    recent: {
      body: {
        date: recent,
        history: [{ date: recent, rates: { BAR: 2 } }],
        rates: { BAR: 2 },
      },
      status: 200,
    },
  });
});
