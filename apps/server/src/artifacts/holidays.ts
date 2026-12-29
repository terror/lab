import { z } from 'zod';

import { fetchLive, keepFresh } from './live';

const HOLIDAYS_URL = 'https://date.nager.at/api/v3/PublicHolidays';

const FRESH_MS = 24 * 60 * 60_000;

export const holidaysQuery = z.object({
  country: z.string().regex(/^[A-Z]{2}$/),
  region: z
    .string()
    .regex(/^[A-Z]{2}-[A-Z0-9]{1,3}$/)
    .optional(),
  year: z.coerce.number().int().min(1975).max(2075),
});

const holidaysSchema = z.array(
  z.object({
    counties: z.array(z.string()).nullable(),
    date: z.string(),
    localName: z.string(),
    name: z.string(),
    types: z.array(z.string()),
  })
);

const readYear = keepFresh(
  FRESH_MS,
  ({ country, year }: { country: string; year: number }) =>
    [country, year].join(),
  ({ country, year }) =>
    fetchLive(`${HOLIDAYS_URL}/${year}/${country}`, holidaysSchema)
);

export async function readHolidays({
  country,
  region,
  year,
}: z.infer<typeof holidaysQuery>) {
  const holidays = await readYear({ country, year });

  return holidays
    .filter(
      ({ counties, types }) =>
        types.includes('Public') &&
        (region === undefined || counties === null || counties.includes(region))
    )
    .map(({ counties, date, localName, name }) => ({
      date,
      localName,
      name,
      regions: counties ?? [],
    }));
}
