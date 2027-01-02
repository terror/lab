import { useMessageScroller } from '@/components/ui/message-scroller';
import { useChatComposer } from '@/lib/chat/chat-composer';
import { markQuote, withQuotes } from '@/lib/chat/quotes';
import { useAnswer } from '@/lib/data/chat-requests';
import { settleDraft } from '@/lib/data/drafts';
import {
  type ModelChoice,
  setConversationModel,
  usePreferredModel,
} from '@/lib/data/models';
import { readImage } from '@/lib/files/attachment-images';
import { focusAtEnd } from '@/lib/focus';
import { attachmentLimitMessage } from '@lab/protocol/attachments';
import { ANSWER_LENGTH } from '@lab/protocol/details';
import { ATTACHMENT_LIMIT } from '@lab/protocol/lengths';
import { LAB_MENTION, askLab, asksLab } from '@lab/protocol/mentions';
import { useMutation } from '@tanstack/react-query';
import { useLocation } from '@tanstack/react-router';
import { useCallback, useEffect } from 'react';

export function useConversationComposer(
  id: number,
  question: string | undefined,
  onSend: () => void,
  shared: boolean
) {
  const { scrollToEnd } = useMessageScroller();
  const { composer, send } = useChatComposer(id);
  const {
    attachments,
    inputRef,
    onAttachmentsChange,
    onQuotesChange,
    quotes,
    skill,
    submitting,
  } = composer;

  const answer = useAnswer(id, question ?? '');

  const write = useLocation({ select: ({ state }) => state.write });

  useEffect(() => {
    if (write !== undefined) {
      focusAtEnd(inputRef.current);
    }
  }, [inputRef, write]);

  const [, setPreferredModel] = usePreferredModel();

  const changeModel = useMutation({
    mutationFn: (model: ModelChoice) => setConversationModel(id, model),
    onSuccess: (_, model) => setPreferredModel(model),
    scope: { id: `composer:${id}` },
  });

  const submit = (content: string) => {
    onSend();
    scrollToEnd({ behavior: 'smooth' });
    send({ attachments, content, quotes, skill });
  };

  const reply = async (content: string) => {
    onSend();
    scrollToEnd({ behavior: 'smooth' });

    try {
      await answer.mutateAsync(withQuotes(quotes, content));
    } catch {
      return;
    }

    settleDraft(id, content);

    onQuotesChange((current) =>
      current.filter((quote) => !quotes.includes(quote))
    );
  };

  const answering =
    question !== undefined &&
    (!shared || asksLab(composer.draft)) &&
    attachments.length === 0 &&
    skill === undefined &&
    withQuotes(quotes, composer.draft.trim()).length <= ANSWER_LENGTH;

  const choose = useCallback(
    (content: string) => {
      onSend();
      scrollToEnd({ behavior: 'smooth' });
      send({
        attachments: [],
        content: shared ? askLab(content) : content,
        quotes: [],
      });
    },
    [onSend, scrollToEnd, send, shared]
  );

  const ask = useCallback(
    (text: string) => {
      onSend();
      scrollToEnd({ behavior: 'smooth' });
      send({
        attachments: [],
        content: LAB_MENTION,
        quotes: [text],
      });
    },
    [onSend, scrollToEnd, send]
  );

  const { mutate: markPicture } = useMutation({
    mutationFn: ({ marked }: { marked: File; name: string }) => {
      if (attachments.length >= ATTACHMENT_LIMIT) {
        throw new Error(attachmentLimitMessage);
      }

      return readImage(marked);
    },
    onSuccess: (attachment, { name }) => {
      onAttachmentsChange((current) => [...current, attachment]);
      onQuotesChange((current) => [...current, markQuote(name)]);
    },
  });

  return {
    ...composer,
    answering,
    ask: submitting ? undefined : ask,
    choose: submitting ? undefined : choose,
    markPicture: (name: string, marked: File) => {
      inputRef.current?.focus();
      markPicture({ marked, name });
    },
    onModelChange: (model: ModelChoice) => changeModel.mutate(model),
    onSubmit: (content: string) =>
      answering ? void reply(content) : submit(content),
    quote: (text: string) => {
      onQuotesChange((current) => [...current, text]);
      inputRef.current?.focus();
    },
    submitting: submitting || answer.isPending,
  };
}
