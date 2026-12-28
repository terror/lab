import { useMessageScroller } from '@/components/ui/message-scroller';
import { useChatComposer } from '@/lib/chat/chat-composer';
import { withQuotes } from '@/lib/chat/quotes';
import { useAnswer } from '@/lib/data/chat-requests';
import { settleDraft } from '@/lib/data/drafts';
import {
  type ModelChoice,
  setConversationModel,
  usePreferredModel,
} from '@/lib/data/models';
import { focusAtEnd } from '@/lib/focus';
import { ANSWER_LENGTH } from '@lab/protocol/details';
import { LAB_MENTION, asksLab } from '@lab/protocol/mentions';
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
  const { attachments, inputRef, onQuotesChange, quotes, submitting } =
    composer;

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

  const submit = (content: string, steer: boolean) => {
    onSend();
    scrollToEnd({ behavior: 'smooth' });
    send({ attachments, content, quotes, steer });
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
    withQuotes(quotes, composer.draft.trim()).length <= ANSWER_LENGTH;

  const choose = useCallback(
    (content: string) => {
      onSend();
      scrollToEnd({ behavior: 'smooth' });
      send({
        attachments: [],
        content: shared ? `${LAB_MENTION} ${content}` : content,
        quotes: [],
        steer: false,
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
        steer: false,
      });
    },
    [onSend, scrollToEnd, send]
  );

  return {
    ...composer,
    answering,
    ask: submitting ? undefined : ask,
    choose: submitting ? undefined : choose,
    onModelChange: (model: ModelChoice) => changeModel.mutate(model),
    onSteer: (content: string) => submit(content, true),
    onSubmit: (content: string) =>
      answering ? void reply(content) : submit(content, false),
    quote: (text: string) => {
      onQuotesChange((current) => [...current, text]);
      inputRef.current?.focus();
    },
    submitting: submitting || answer.isPending,
  };
}
