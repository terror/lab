import { useSyncExternalStore } from 'react';

import { onServerChange } from './server';

export type DraftKey = number | 'new';

const drafts = new Map<DraftKey, string>();

const listeners = new Set<() => void>();

function changed() {
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

onServerChange(() => {
  drafts.clear();
  changed();
});

export function readDraft(key: DraftKey) {
  return drafts.get(key) ?? '';
}

export function writeDraft(key: DraftKey, text: string) {
  drafts.set(key, text);
  changed();
}

export function returnToDraft(key: DraftKey, texts: readonly string[]) {
  writeDraft(
    key,
    [...texts, readDraft(key)].filter((text) => text.trim()).join('\n\n')
  );
}

export function useDraft(key: DraftKey) {
  return useSyncExternalStore(subscribe, () => readDraft(key));
}
