import { z } from 'zod';

import { fetchLive, keepFresh } from './live';

const RATES_URL = 'https://api.frankfurter.dev/v1';

const FRESH_MS = 60 * 60_000;

const DAY_MS = 24 * 60 * 60_000;

const CLOSED_DAYS = 7;

const currency = z.string().regex(/^[A-Z]{3}$/);

export const ratesQuery = z.object({
  base: currency,
  days: z.coerce.number().int().min(0).max(365).default(0),
  to: z
    .string()
    .transform((codes) => codes.split(','))
    .pipe(z.array(currency).min(1).max(10)),
});

type RatesQuery = z.infer<typeof ratesQuery>;

const ratesSchema = z.object({
  rates: z.record(z.string(), z.record(z.string(), z.number())),
});

function daysAgo(days: number) {
  return new Date(Date.now() - days * DAY_MS).toISOString().slice(0, 10);
}

async function fetchRates({ base, days, to }: RatesQuery) {
  const query = new URLSearchParams({ base, symbols: to.join() });

  const { rates } = await fetchLive(
    `${RATES_URL}/${daysAgo(days + CLOSED_DAYS)}..?${query.toString()}`,
    ratesSchema
  );

  const history = Object.entries(rates)
    .map(([date, values]) => ({ date, rates: values }))
    .toSorted((a, b) => a.date.localeCompare(b.date));

  const latest = history.at(-1);

  if (!latest) {
    throw new Error(`There are no rates for ${base}`);
  }

  const from = daysAgo(days);

  return {
    ...latest,
    history: days === 0 ? [] : history.filter(({ date }) => date >= from),
  };
}

export const readRates = keepFresh(
  FRESH_MS,
  ({ base, days, to }: RatesQuery) => [base, days, ...to].join(),
  fetchRates
);
