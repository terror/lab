import { useCallback, useMemo } from 'react';

import { type OnSaved, followSaves } from './app-saves';
import { artifactCalls } from './artifact-calls';
import { useLibraryImages } from './library';

export function useAppFrame({
  artifactId,
  chatless = false,
  conversationId,
  html: made,
  reader,
}: {
  artifactId: string;
  chatless?: boolean;
  conversationId: number;
  html: string;
  reader: boolean;
}) {
  const html = useLibraryImages(
    made,
    conversationId,
    chatless ? artifactId : undefined
  );

  const call = useMemo(
    () => artifactCalls(conversationId, artifactId, reader),
    [artifactId, conversationId, reader]
  );

  const watch = useCallback(
    (onSaved: OnSaved) => followSaves(conversationId, artifactId, onSaved),
    [artifactId, conversationId]
  );

  return html === undefined ? undefined : { html, on: { call, watch } };
}
