import {
  keepInMemory,
  keepStored,
  readStored,
  removeStored,
  usePersistentState,
} from '@/lib/storage';
import { type SetStateAction, useCallback } from 'react';
import { z } from 'zod';

import { forgetRequest } from './chat-requests';

const draftSchema = z.string();

export type DraftId =
  | number
  | 'ask'
  | 'new'
  | 'scheduled'
  | 'shared'
  | 'temporary'
  | `project:${number}`
  | `side:${number}`;

function draftKey(id: DraftId) {
  return `draft:${id}`;
}

export function keepDraftInMemory(id: DraftId) {
  keepInMemory(draftKey(id));
}

export function clearDraft(id: DraftId) {
  removeStored(draftKey(id));
}

export function settleDraft(id: DraftId, sent: string) {
  if (readStored(draftKey(id), draftSchema, '').trim() === sent) {
    clearDraft(id);
  }
}

export function writeDraft(id: DraftId, text: string) {
  keepStored(draftKey(id), text);
}

export function useDraft(id: DraftId) {
  const [draft, storeDraft] = usePersistentState(draftKey(id), draftSchema, '');

  const setDraft = useCallback(
    (next: SetStateAction<string>) =>
      storeDraft(
        typeof next === 'function'
          ? next(readStored(draftKey(id), draftSchema, ''))
          : next
      ),
    [id, storeDraft]
  );

  return [draft, setDraft] as const;
}

export function useOutgoingDraft(id: DraftId) {
  const [draft, setDraft] = useDraft(id);

  const changeDraft = useCallback(
    (next: SetStateAction<string>) => {
      forgetRequest(id);
      setDraft(next);
    },
    [id, setDraft]
  );

  return [draft, changeDraft] as const;
}

export function appendDraft(id: DraftId, message: string) {
  writeDraft(
    id,
    addToDraft(readStored(draftKey(id), draftSchema, ''), message)
  );
}

export function addToDraft(draft: string, message: string) {
  return draft.trim() ? `${draft.trimEnd()}\n\n${message}` : message;
}
