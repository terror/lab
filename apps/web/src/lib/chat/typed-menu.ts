export type Group<T> = { label: string; options: readonly T[] };

type Named = { name: string; words?: readonly string[] };

type Typed = { at: number; query: string };

const LOOSE = 3;

const SHOWN = 3;

const mention = /(?<![\p{L}\p{N}_@.+-])@((?!\s)[^@\n]*)$/u;

const slash = /(?:^|\s)\/((?!\s)[^/@\n]*)$/;

export function typedMention(
  draft: string,
  caret: number,
  known: readonly string[]
): Typed | undefined {
  const query = mention.exec(draft.slice(0, caret))?.[1];

  if (query === undefined) {
    return undefined;
  }

  const finished = known.some((name) =>
    `${query} `.toLowerCase().startsWith(`${name} `.toLowerCase())
  );

  return finished ? undefined : { at: caret - query.length - 1, query };
}

export function typedSlash(
  draft: string,
  caret: number
): (Typed & { alone: boolean }) | undefined {
  const query = slash.exec(draft.slice(0, caret))?.[1];

  if (query === undefined) {
    return undefined;
  }

  const at = caret - query.length - 1;

  return {
    alone: `${draft.slice(0, at)}${draft.slice(caret)}`.trim() === '',
    at,
    query,
  };
}

function rankOf({ name, words = [] }: Named, query: string) {
  const text = name.toLowerCase();

  if (text === query || words.includes(query)) {
    return 0;
  }

  if (text.startsWith(query)) {
    return 1;
  }

  if (
    [...text.split(/[\s.-]+/), ...words].some((word) => word.startsWith(query))
  ) {
    return 2;
  }

  return text.includes(query) ? LOOSE : Infinity;
}

export function matchGroups<T extends Named>(
  groups: readonly Group<T>[],
  typed: string
): { groups: Group<T>[]; sure: boolean } {
  if (typed === '') {
    return {
      groups: groups.filter(({ options }) => options.length > 0),
      sure: true,
    };
  }

  const query = typed.toLowerCase();

  const ranked = groups.map(({ label, options }) => {
    const hits = options
      .map((option) => ({ option, rank: rankOf(option, query) }))
      .toSorted((a, b) => a.rank - b.rank);

    return { best: hits[0]?.rank ?? Infinity, hits, label };
  });

  const sure = ranked.some(({ best }) => best < LOOSE);

  const limit = sure ? LOOSE : Infinity;

  return {
    groups: ranked
      .filter(({ best }) => best < limit)
      .toSorted((a, b) => a.best - b.best)
      .map(({ hits, label }) => ({
        label,
        options: hits
          .filter(({ rank }) => rank < limit)
          .slice(0, SHOWN)
          .map(({ option }) => option),
      })),
    sure,
  };
}
