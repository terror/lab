import { expect, spyOn, test } from 'bun:test';

import { artifactChat, call } from '../../test/client';
import { person } from '../../test/people';

function forecast(times: string[]) {
  return {
    current: {
      apparent_temperature: 1,
      is_day: 0,
      precipitation: 2,
      relative_humidity_2m: 3,
      temperature_2m: 4,
      time: '2026-01-01T00:15',
      weather_code: 2,
      wind_speed_10m: 5,
    },
    daily: {
      precipitation_probability_max: [6],
      sunrise: ['2026-01-01T08:00'],
      sunset: ['2026-01-01T16:00'],
      temperature_2m_max: [7],
      temperature_2m_min: [8],
      time: ['2026-01-01'],
      weather_code: [73],
    },
    hourly: {
      is_day: times.map(() => 1),
      precipitation_probability: times.map(() => null),
      temperature_2m: times.map(() => 9),
      time: times,
      weather_code: times.map(() => 0),
    },
  };
}

test('an app reads the forecast for a place rounded to about a kilometer, and a failed one is tried again', async () => {
  const { headers } = await person();

  const id = await artifactChat(headers);

  const responses = [
    new Response(null, { status: 500 }),
    Response.json(forecast(['2026-01-01T00:00', '2026-01-01T01:00'])),
  ];

  const asked: (string | null)[] = [];

  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | Request | URL) => {
        const { searchParams } = new URL(
          input instanceof Request ? input.url : input
        );

        asked.push(searchParams.get('latitude'));

        return responses.shift() ?? Response.error();
      },
      { preconnect: fetch.preconnect }
    )
  );

  const read = (latitude: number) =>
    call(
      headers,
      'GET',
      `/conversations/${id}/artifacts/bar/weather?latitude=${latitude}&longitude=2`
    );

  const failed = await read(1.23456);
  const shown = await read(1.23456);
  const again = await read(1.2301);

  expect({ again, asked, failed, shown }).toEqual({
    again: shown,
    asked: ['1.23', '1.23'],
    failed: {
      body: { error: 'The forecast couldn’t be loaded.' },
      status: 502,
    },
    shown: {
      body: {
        days: [
          {
            condition: 'Snow',
            date: '2026-01-01',
            high: 7,
            icon: 'cloud-snow',
            low: 8,
            rainChance: 6,
            sunrise: '2026-01-01T08:00',
            sunset: '2026-01-01T16:00',
          },
        ],
        hours: [
          {
            condition: 'Clear',
            icon: 'sun',
            rainChance: null,
            temperature: 9,
            time: '2026-01-01T01:00',
          },
        ],
        now: {
          condition: 'Partly cloudy',
          feelsLike: 1,
          humidity: 3,
          icon: 'cloud-moon',
          rain: 2,
          temperature: 4,
          time: '2026-01-01T00:15',
          wind: 5,
        },
      },
      status: 200,
    },
  });
});
