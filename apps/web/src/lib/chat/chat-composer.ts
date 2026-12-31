import { splitQuotes, withQuotes } from '@/lib/chat/quotes';
import { splitSkill, withSkill } from '@/lib/chat/skill';
import {
  type Attachment,
  settleAttachments,
  useUnsentAttachments,
} from '@/lib/data/attachments';
import { abortConversation, sendMessage } from '@/lib/data/chat-requests';
import { refreshChatLists, refreshSummary } from '@/lib/data/conversations';
import { settleDraft, useOutgoingDraft } from '@/lib/data/drafts';
import { usePreference } from '@/lib/data/preferences';
import { settleSkill, useUnsentSkill } from '@/lib/data/skills';
import { useUnsent } from '@/lib/storage';
import {
  useIsMutating,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { useRef } from 'react';

export type OutgoingMessage = {
  attachments: Attachment[];
  content: string;
  quotes: string[];
  skill?: string;
};

const noQuotes: string[] = [];

export function useQuotes(id: number) {
  return useUnsent({ empty: noQuotes, name: `quotes:${id}` });
}

export function useChatComposer(
  id: number,
  about?: string,
  prompt = (content: string) => content
) {
  const queryClient = useQueryClient();
  const [followUp] = usePreference('followUp');
  const [draft, setDraft] = useOutgoingDraft(id);
  const [attachments, setAttachments] = useUnsentAttachments(id);
  const [quotes, setQuotes] = useQuotes(id);
  const [skill, setSkill] = useUnsentSkill(id);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const sendKey = ['send', id];

  const submitting = useIsMutating({ mutationKey: sendKey }) > 0;

  const send = useMutation({
    mutationFn: (message: OutgoingMessage) =>
      sendMessage(
        id,
        withQuotes(
          about === undefined ? message.quotes : [about, ...message.quotes],
          withSkill(message.skill, prompt(message.content))
        ),
        message.attachments,
        followUp === 'steer'
      ),
    mutationKey: sendKey,
    onSuccess: (_, sent) => {
      settleDraft(id, sent.content);
      settleAttachments(id, sent.attachments);
      settleSkill(id, sent.skill);

      setQuotes((current) =>
        current.filter((quote) => !sent.quotes.includes(quote))
      );

      void refreshChatLists(queryClient);
      void refreshSummary(queryClient, id);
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

      const content = messages
        .map(({ text }) => text)
        .filter(Boolean)
        .join('\n\n');

      const { skill: withdrawnSkill, text } =
        skill === undefined ? splitSkill(content) : { skill, text: content };

      setSkill(withdrawnSkill);

      setDraft((current) =>
        [text, current.trim()].filter(Boolean).join('\n\n')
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
      draftId: id,
      inputRef,
      onAttachmentsChange: setAttachments,
      onDraftChange: setDraft,
      onQuotesChange: setQuotes,
      onSkillChange: setSkill,
      onStop: () => {
        if (!stop.isPending) {
          stop.mutate();
        }
      },
      quotes,
      skill,
      submitting,
    },
    send: send.mutate,
  };
}
