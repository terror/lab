import { replyText } from '@/components/chat/assistant-message';
import { useNewChat } from '@/lib/chat/new-chat';
import type { Row } from '@/lib/chat/rows';
import { useMemo } from 'react';

export function useCommandContext(
  id: number | undefined,
  committed: readonly Row[]
) {
  const newChat = useNewChat();

  const lastReply = useMemo(() => {
    const row = committed.findLast(({ kind }) => kind === 'assistant');

    const text = row?.kind === 'assistant' ? replyText(row.parts) : '';

    return text || undefined;
  }, [committed]);

  return useMemo(
    () => ({ conversationId: id, lastReply, newChat }),
    [id, lastReply, newChat]
  );
}
