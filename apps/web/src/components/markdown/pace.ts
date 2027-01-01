import { useEffect, useEffectEvent, useState } from 'react';

import { type Fence, closes, openFence } from './islands';

const LONG = 2000;

export const PAUSE_MS = 400;

function dividesTable(line: string) {
  return /^[\s>|:-]+$/.test(line) && line.includes('|') && line.includes('-');
}

export function endsInLongBlock(markdown: string) {
  if (markdown.length < LONG) {
    return false;
  }

  const lines = markdown.split('\n');

  let at = 0;
  let fence: Fence | undefined;
  let start: number | undefined;

  for (const [index, line] of lines.entries()) {
    if (fence) {
      if (closes(line, fence)) {
        fence = undefined;
        start = undefined;
      }
    } else {
      fence = openFence(line);

      if (fence) {
        start = at;
      } else if (index < lines.length - 1 && /^[\s>]*$/.test(line)) {
        start = undefined;
      } else if (dividesTable(line)) {
        start ??= at;
      }
    }

    at += line.length + 1;
  }

  return start !== undefined && markdown.length - start >= LONG;
}

export function usePaced(text: string, streaming: boolean) {
  const [shown, setShown] = useState(text);

  const behind =
    streaming &&
    text !== shown &&
    text.startsWith(shown) &&
    endsInLongBlock(text);

  if (!behind && text !== shown) {
    setShown(text);
  }

  const catchUp = useEffectEvent(() => setShown(text));

  useEffect(() => {
    if (!behind) {
      return undefined;
    }

    const timer = setInterval(catchUp, PAUSE_MS);

    return () => clearInterval(timer);
  }, [behind]);

  return behind ? shown : text;
}
