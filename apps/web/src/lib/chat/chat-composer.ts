import { splitQuotes, withQuotes } from '@/lib/chat/quotes';
import { type Attachment, useUnsentAttachments } from '@/lib/data/attachments';
import { abortConversation, sendMessage } from '@/lib/data/chat-requests';
import { conversationsQueryKey } from '@/lib/data/conversations';
import { settleDraft, useDraft } from '@/lib/data/drafts';
import { usePreference } from '@/lib/data/preferences';
import { useUnsent } from '@/lib/storage';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';

export type OutgoingMessage = {
  attachments: Attachment[];
  content: string;
  quotes: string[];
};

const noQuotes: string[] = [];

export function useQuotes(id: number) {
  return useUnsent(`quotes:${id}`, noQuotes);
}

export function useChatComposer(
  id: number,
  about?: string,
  prompt = (content: string) => content
) {
  const queryClient = useQueryClient();
  const [followUp] = usePreference('followUp');
  const [draft, setDraft] = useDraft(id);
  const [attachments, setAttachments] = useUnsentAttachments(id);
  const [quotes, setQuotes] = useQuotes(id);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const send = useMutation({
    mutationFn: (message: OutgoingMessage) =>
      sendMessage(
        id,
        withQuotes(
          about === undefined ? message.quotes : [about, ...message.quotes],
          prompt(message.content)
        ),
        message.attachments,
        followUp === 'steer'
      ),
    onSuccess: (_, sent) => {
      settleDraft(id, sent.content);

      setQuotes((current) =>
        current.filter((quote) => !sent.quotes.includes(quote))
      );

      setAttachments((current) =>
        current.filter((attachment) => !sent.attachments.includes(attachment))
      );

      void queryClient.invalidateQueries({ queryKey: conversationsQueryKey });
    },
    scope: { id: `composer:${id}` },
  });

  const stop = useMutation({
    mutationFn: () => abortConversation(id),
    onSuccess: (withdrawn) => {
      if (withdrawn.length === 0) {
        return;
      }

      const messages = withdrawn.map(({ content }) => splitQuotes(content));

      setQuotes((current) => [
        ...messages.flatMap((message) =>
          message.quotes.filter((quote) => quote !== about)
        ),
        ...current,
      ]);

      setDraft((current) =>
        [...messages.map(({ text }) => text), current.trim()]
          .filter(Boolean)
          .join('\n\n')
      );

      setAttachments((current) => [
        ...withdrawn.flatMap((message) => message.attachments),
        ...current,
      ]);
    },
  });

  return {
    composer: {
      attachments,
      draft,
      inputRef,
      onAttachmentsChange: setAttachments,
      onDraftChange: setDraft,
      onQuotesChange: setQuotes,
      onStop: () => {
        if (!stop.isPending) {
          stop.mutate();
        }
      },
      quotes,
      submitting: send.isPending,
    },
    send: send.mutate,
  };
}
