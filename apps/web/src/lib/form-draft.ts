import type { z } from 'zod';

import { readStored, removeStored, usePersistentState } from './storage';

function same(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function useFormDraft<T>(
  id: string,
  schema: z.ZodType<T | undefined>,
  saved: T
) {
  const key = `form:${id}`;

  const [draft, setDraft] = usePersistentState(key, schema, undefined);

  return {
    discard: () => removeStored(key),
    setValue: (next: T) => setDraft(same(next, saved) ? undefined : next),
    settle: (sent: T) => {
      if (same(readStored(key, schema, undefined), sent)) {
        removeStored(key);
      }
    },
    value: draft ?? saved,
  };
}
