import type { UnreadChats } from '@/lib/data/conversations';
import { useState } from 'react';

function newestFinish(
  chats: UnreadChats['chats'] | undefined,
  selected: number | undefined
) {
  return (
    chats &&
    (chats
      .filter(({ failure, id }) => id !== selected && !failure)
      .map(({ finishedAt }) => finishedAt)
      .toSorted()
      .at(-1) ??
      '')
  );
}

export function useFreshFinish(
  chats: UnreadChats['chats'] | undefined,
  selected?: number
) {
  const newest = newestFinish(chats, selected);

  const [seen, setSeen] = useState(newest);
  const [fresh, setFresh] = useState<string>();

  if (seen !== newest) {
    const newer = seen !== undefined && newest !== undefined && newest > seen;

    setSeen(newest);
    setFresh(newer ? newest : undefined);
  }

  return fresh;
}
