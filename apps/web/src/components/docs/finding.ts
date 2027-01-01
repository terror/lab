import type { Page } from '@lab/protocol/docs';

import { anchorOf } from './blocks';

const MOST = 12;

const BEFORE = 30;

const LONGEST = 110;

const filler = new Set(
  'a an and are can do does for how i in is it lab my of on or the to what when where who why with you your'.split(
    ' '
  )
);

export type Place = {
  anchor?: string;
  page: Page;
  text: string;
  title: string;
};

function plain(source: string) {
  return source
    .replaceAll(/<!-- .+? -->/g, '')
    .replaceAll(/^(?:```.*|#+ .+|\|[ |:-]+\||(?:-|\d+\.) )/gm, '')
    .replaceAll(/\[(.+?)\]\([^)]+\)/g, '$1')
    .replaceAll(/[*`|]/g, '')
    .replaceAll(/\s+/g, ' ')
    .trim();
}

export function placesIn(page: Page): Place[] {
  const shown = page.source.replaceAll(
    /<!-- picture (?:(?!<!--)[^])*<!-- end -->/g,
    (picture) => picture.replaceAll(/^#+ /gm, '')
  );

  const [intro = '', ...parts] = shown.split(/^#{2,3} (.+)$/m);

  return [
    { page, text: plain(`${page.detail}\n${intro}`), title: page.title },
    ...parts.flatMap((title, index) =>
      index % 2 === 0
        ? [
            {
              anchor: anchorOf(title),
              page,
              text: plain(parts[index + 1] ?? ''),
              title: title.replace(/^\d+\. /, '').replaceAll('`', ''),
            },
          ]
        : []
    ),
  ];
}

function wordsOf(query: string) {
  const words = query
    .toLowerCase()
    .replaceAll('’', "'")
    .split(/[^a-z0-9.'-]+/)
    .filter(Boolean);

  const telling = words.filter((word) => !filler.has(word));

  return telling.length > 0 ? telling : words;
}

function includes(text: string, word: string) {
  return text.toLowerCase().replaceAll('’', "'").includes(word);
}

function worth({ anchor, page, text, title }: Place, word: string): number {
  if (includes(title, word)) {
    return anchor === undefined ? 9 : 6;
  }

  if (includes(page.title, word)) {
    return 3;
  }

  return includes(text, word) ? 1 : 0;
}

export function find(places: readonly Place[], query: string) {
  const words = wordsOf(query);

  const ranked = places.map((place) => {
    const points = words.map((word) => worth(place, word));

    return {
      found: points.filter((point) => point > 0).length,
      place,
      points: points.reduce((total, point) => total + point, 0),
    };
  });

  const most = Math.max(1, ...ranked.map(({ found }) => found));

  return ranked
    .filter(({ found }) => found === most)
    .toSorted((a, b) => b.points - a.points)
    .slice(0, MOST)
    .map(({ place }) => place);
}

export function excerpt(text: string, query: string) {
  const lower = text.toLowerCase().replaceAll('’', "'");

  const at = Math.max(
    0,
    Math.min(
      ...wordsOf(query)
        .map((word) => lower.indexOf(word))
        .filter((index) => index >= 0),
      text.length
    )
  );

  const start =
    at <= BEFORE || at === text.length ? 0 : text.indexOf(' ', at - BEFORE) + 1;

  return `${start > 0 ? '…' : ''}${text.slice(start, start + LONGEST)}`;
}
