import { type Change, parseChanges } from '@lab/protocol/changelog';

const ROOT = '../../../../../changelog/';

export type Day = { changes: Change[]; date: string };

export type Month = { count: number; days: Day[]; month: string };

export function byMonth(changes: Change[]): Month[] {
  const months = Map.groupBy(changes, ({ date }) => date.slice(0, 7));

  return Array.from(months, ([month, all]) => ({
    count: all.length,
    days: Array.from(
      Map.groupBy(all, ({ date }) => date),
      ([date, onDay]) => ({ changes: onDay, date })
    ),
    month,
  }));
}

const files = import.meta.glob<string>('../../../../../changelog/*/*.md', {
  eager: true,
  import: 'default',
  query: '?raw',
});

export const changelog = parseChanges(
  Object.fromEntries(
    Object.entries(files).map(([path, source]) => [
      path.slice(ROOT.length),
      source,
    ])
  )
);
