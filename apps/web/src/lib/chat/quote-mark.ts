import { useEffect } from 'react';

import {
  foundPattern,
  foundRanges,
  markRanges,
  rowElement,
} from './found-text';

export function useQuoteMark(
  answer: string | undefined,
  quotes: readonly string[]
) {
  useEffect(() => {
    const root = document.querySelector('[data-chat=main]');

    const row = root && answer && rowElement(root, answer);

    if (!row) {
      return undefined;
    }

    const blocks = [...row.querySelectorAll('[data-quotable]')];

    markRanges(
      'quoted',
      quotes.flatMap((quote) => {
        const pattern = foundPattern(quote, []);

        return pattern
          ? blocks.flatMap((block) => foundRanges(block, pattern)).slice(0, 1)
          : [];
      })
    );

    return () => markRanges('quoted', []);
  }, [answer, quotes]);
}
