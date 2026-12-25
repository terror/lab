import { splitQuotes, withQuotes } from '@/lib/chat/quotes';
import { type Attachment, useUnsentAttachments } from '@/lib/data/attachments';
import {
  abortConversation,
  conversationsQueryKey,
  sendMessage,
  settleDraft,
  useDraft,
} from '@/lib/data/conversations';
import { useLateError } from '@/lib/data/mutations';
import { useUnsent } from '@/lib/storage';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type SetStateAction, useRef } from 'react';

export type OutgoingMessage = {
  attachments: Attachment[];
  content: string;
  quotes: string[];
  steer: boolean;
};

const noQuotes: string[] = [];

export function useChatComposer(id: number, about?: string) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useDraft(id);
  const [attachments, setAttachments] = useUnsentAttachments(id);
  const [quotes, setQuotes] = useUnsent(`quotes:${id}`, noQuotes);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const lateError = useLateError();

  const send = useMutation({
    meta: { inlineError: true },
    mutationFn: (message: OutgoingMessage) =>
      sendMessage(
        id,
        withQuotes(
          about === undefined ? message.quotes : [about, ...message.quotes],
          message.content
        ),
        message.attachments,
        message.steer
      ),
    onError: lateError,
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
      error: send.error?.message,
      inputRef,
      onAttachmentsChange: setAttachments,
      onDraftChange: (value: SetStateAction<string>) => {
        if (send.isError) {
          send.reset();
        }

        setDraft(value);
      },
      onQuotesChange: setQuotes,
      onStop: () => {
        if (!stop.isPending) {
          stop.mutate();
        }
      },
      quotes,
      submitting: send.isPending,
    },
    resetSend: send.reset,
    send: send.mutate,
  };
}
