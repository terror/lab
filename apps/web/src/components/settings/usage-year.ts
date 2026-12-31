import type { Usage } from '@/lib/data/usage';
import { plural } from '@/lib/format';

export type Day = Usage['daily'][number];

const KEYED_DAYS = 8;

const weekdayName = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  weekday: 'long',
});

const listed = new Intl.ListFormat('en-US');

function weekday(date: string) {
  return (new Date(date).getUTCDay() + 6) % 7;
}

function favorites(used: Day[]) {
  const days = Array.from({ length: 7 }, (_, index) => ({
    count: used.filter(({ date }) => weekday(date) === index).length,
    index,
  }));

  const ranked = days.toSorted((first, second) => second.count - first.count);

  const clear = [2, 1].find(
    (count) => (ranked[count - 1]?.count ?? 0) > (ranked[count]?.count ?? 0)
  );

  return ranked
    .slice(0, clear ?? 0)
    .toSorted((first, second) => first.index - second.index)
    .map(({ index }) => `${weekdayName.format(Date.UTC(2024, 0, 1 + index))}s`);
}

function sentence(used: Day[]) {
  const days = `You used Lab on ${plural(used.length, 'day')}`;

  if (used.length < KEYED_DAYS) {
    return `${days}. Each day you use it fills a square.`;
  }

  const most = favorites(used);

  return most.length === 0
    ? `${days}.`
    : `${days}, most often on ${listed.format(most)}.`;
}

export function usageYear(daily: Day[]) {
  const used = daily.filter(({ tokens }) => tokens > 0);
  const sizes = used.map(({ tokens }) => tokens).toSorted((a, b) => a - b);
  const keyed = used.length >= KEYED_DAYS;

  const steps = [1, 2, 3].map(
    (quarter) => sizes[Math.floor((sizes.length * quarter) / 4)] ?? 0
  );

  const level = ({ date, tokens }: Day) => {
    if (tokens === 0) {
      return date < (used[0]?.date ?? '') ? undefined : 0;
    }

    return keyed ? 1 + steps.filter((step) => tokens >= step).length : 3;
  };

  const offset = weekday(daily[0]?.date ?? '');

  const cells = daily.map((day, index) => ({
    ...day,
    level: level(day),
    row: (index + offset) % 7,
    week: Math.floor((index + offset) / 7),
  }));

  return { cells, keyed, sentence: sentence(used), used: used.length };
}
