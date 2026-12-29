const LIKENESS = 0.5;

const SHOWN_LENGTH = 2000;

const COMPARED_LINES = 40;

function wordsOf(line: string) {
  return new Set(line.match(/[\p{L}\p{N}_-]+|[^\s\p{L}\p{N}_-]/gu));
}

function likeness(first: ReadonlySet<string>, second: ReadonlySet<string>) {
  if (first.size === 0 && second.size === 0) {
    return 1;
  }

  const shared = [...first].filter((word) => second.has(word)).length;

  return (2 * shared) / (first.size + second.size);
}

export function closestText(content: string, wanted: string) {
  const lines = content.split('\n');

  const target = wanted.trim().split('\n');

  const compared = target.slice(0, COMPARED_LINES).map(wordsOf);

  const words = lines.map(wordsOf);

  const best = lines.reduce(
    (current, _, start) => {
      const score =
        compared.reduce(
          (sum, line, index) =>
            sum + likeness(line, words[start + index] ?? new Set()),
          0
        ) / compared.length;

      return score > current.score ? { score, start } : current;
    },
    { score: 0, start: 0 }
  );

  const text = lines.slice(best.start, best.start + target.length).join('\n');

  return best.score >= LIKENESS && text.length <= SHOWN_LENGTH
    ? text
    : undefined;
}
