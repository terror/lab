import {
  foundRanges,
  markRanges,
  rowElement,
  textPattern,
} from '@/lib/chat/found-text';
import { useEffect } from 'react';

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
        const pattern = textPattern(quote);

        return blocks
          .flatMap((block) => foundRanges(block, pattern))
          .slice(0, 1);
      })
    );

    return () => markRanges('quoted', []);
  }, [answer, quotes]);
}
