import { useState } from 'react';
import type { z } from 'zod';

import { readStored, removeStored, usePersistentState } from './storage';

function same(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function changed<T>(next: T, saved: T) {
  return next === saved ? undefined : next;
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
  const [touched, setTouched] = useState(false);

  const current = touched || !versioned || same(base, saved);
  const shown = current ? draft : undefined;

  const discard = () => {
    removeStored(key);
    removeStored(baseKey);
  };

  return {
    discard,
    from: shown === undefined ? saved : (base ?? saved),
    setValue: (next: T) => {
      if (same(next, saved)) {
        discard();
        return;
      }

      if (versioned && shown === undefined) {
        setBase(saved);
      }

      setTouched(true);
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
    value: shown ?? saved,
  };
}
