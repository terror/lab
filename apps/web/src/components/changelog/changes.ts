const ROOT = '../../../../../changelog/';

const NAME = /^(\d{4}-\d{2}-\d{2})\/(\d+)\.md$/;

const ENTRY =
  /^# (.+)\n\n((?!https:)\S.*(?:\n\S.*)*)\n(?:\n(https:\/\/github\.com\/user-attachments\/assets\/[\w-]+)\n)?$/;

export type Change = {
  date: string;
  description: string;
  number: number;
  title: string;
  video?: string;
};

export type Day = { changes: Change[]; date: string };

export type Month = { count: number; days: Day[]; month: string };

function parseChange(file: string, source: string): Change {
  const [, date, number] = NAME.exec(file) ?? [];

  if (!date) {
    throw new Error(
      `changelog/${file} isn’t named after its day and pull request`
    );
  }

  const [, title, description, video] = ENTRY.exec(source) ?? [];

  if (!title || !description) {
    throw new Error(
      `changelog/${file} isn’t a title, a description and at most one video`
    );
  }

  return {
    date,
    description: description.replaceAll('\n', ' '),
    number: Number(number),
    title,
    ...(video && { video }),
  };
}

export function parseChanges(files: Readonly<Record<string, string>>) {
  return Object.entries(files)
    .map(([file, source]) => parseChange(file, source))
    .toSorted((a, b) => b.date.localeCompare(a.date) || b.number - a.number);
}

export function matching(changes: Change[], search: string) {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);

  return changes.filter(({ description, title }) => {
    const text = `${title} ${description}`.toLowerCase();

    return words.every((word) => text.includes(word));
  });
}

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
