import type { Attachment } from '@lab/protocol/schemas';
import { useSyncExternalStore } from 'react';

import { onServerChange } from './server';

export type DraftKey = number | 'new';

export type Draft = { attachments: readonly Attachment[]; content: string };

const emptyDraft: Draft = { attachments: [], content: '' };

const drafts = new Map<DraftKey, Draft>();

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
  return drafts.get(key) ?? emptyDraft;
}

export function writeDraft(key: DraftKey, change: Partial<Draft>) {
  drafts.set(key, { ...readDraft(key), ...change });
  changed();
}

export function clearDraft(key: DraftKey) {
  writeDraft(key, emptyDraft);
}

export function returnToDraft(key: DraftKey, returned: readonly Draft[]) {
  const all = [...returned, readDraft(key)];

  writeDraft(key, {
    attachments: all.flatMap(({ attachments }) => attachments),
    content: all
      .map(({ content }) => content)
      .filter((content) => content.trim())
      .join('\n\n'),
  });
}

export function useDraft(key: DraftKey) {
  return useSyncExternalStore(subscribe, () => readDraft(key));
}
