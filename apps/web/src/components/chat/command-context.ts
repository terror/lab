import { replyText } from '@/components/chat/assistant-message';
import type { Row } from '@/lib/chat/rows';
import { focusNewChat } from '@/lib/data/capabilities';
import { useNavigate } from '@tanstack/react-router';
import { useMemo } from 'react';

export function useCommandContext(
  id: number | undefined,
  committed: readonly Row[]
) {
  const navigate = useNavigate();

  const lastReply = useMemo(() => {
    const row = committed.findLast(({ kind }) => kind === 'assistant');

    const text = row?.kind === 'assistant' ? replyText(row.parts) : '';

    return text || undefined;
  }, [committed]);

  return useMemo(
    () => ({
      conversationId: id,
      lastReply,
      newChat: () => {
        focusNewChat();
        void navigate({ to: '/' });
      },
    }),
    [id, lastReply, navigate]
  );
}
