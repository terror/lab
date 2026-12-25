import type { z } from 'zod';

import { readStored, removeStored, usePersistentState } from './storage';

function same(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function useFormDraft<T>(
  id: string,
  schema: z.ZodType<T | undefined>,
  saved: T,
  versioned = false
) {
  const key = `form:${id}`;
  const baseKey = `form-base:${id}`;

  const [draft, setDraft] = usePersistentState(key, schema, undefined);
  const [base, setBase] = usePersistentState(baseKey, schema, undefined);

  const outdated = versioned && !same(base, saved);

  const discard = () => {
    removeStored(key);
    removeStored(baseKey);
  };

  return {
    discard,
    setValue: (next: T) => {
      if (same(next, saved)) {
        discard();
        return;
      }

      if (versioned) {
        setBase(saved);
      }

      setDraft(next);
    },
    settle: (sent: T) => {
      const kept = readStored(key, schema, undefined);

      if (same(kept, sent)) {
        discard();
      } else if (versioned && kept !== undefined) {
        setBase(sent);
      }
    },
    value: outdated ? saved : (draft ?? saved),
  };
}
