import { type Speaker, useChosen } from '@/components/chat/speakers';
import { Composer } from '@/components/composer/composer';
import { useUnsentAttachments } from '@/lib/data/attachments';
import { settleDraft, useDraft } from '@/lib/data/drafts';
import { useChatModel } from '@/lib/data/models';
import { useStartChat } from '@/lib/data/start-chat';
import type { ComponentProps, Ref } from 'react';

export function StartComposer({
  background = false,
  draft: draftKey,
  inputRef,
  mentionable,
  people,
  placeholder,
  projectId,
  prompt = (content) => content,
}: {
  background?: boolean;
  draft: Parameters<typeof useDraft>[0];
  inputRef?: Ref<HTMLTextAreaElement>;
  mentionable?: Speaker[];
  people?: string[];
  placeholder?: string;
  projectId?: number;
  prompt?: (content: string) => string;
}) {
  const [draft, setDraft] = useDraft(draftKey);
  const [model, setModel] = useChatModel();
  const [attachments, setAttachments] = useUnsentAttachments(draftKey);

  const start = useStartChat({ people, projectId });

  const behind = useStartChat({ background: true, people, projectId });

  const send = async (via: typeof start, content: string) => {
    try {
      await via.mutateAsync({ attachments, content: prompt(content), model });
    } catch {
      return;
    }

    settleDraft(draftKey, content);

    setAttachments((current) =>
      current.filter((attachment) => !attachments.includes(attachment))
    );
  };

  return (
    <Composer
      attachments={attachments}
      draft={draft}
      inputRef={inputRef}
      model={model}
      onAttachmentsChange={setAttachments}
      onBackground={
        background ? (content) => void send(behind, content) : undefined
      }
      onDraftChange={setDraft}
      onModelChange={setModel}
      onSubmit={(content) => void send(start, content)}
      people={mentionable}
      placeholder={placeholder}
      shared={people !== undefined}
      submitting={start.isPending || behind.isPending}
    />
  );
}

export function SharedStartComposer({
  inputRef,
  people,
}: Pick<ComponentProps<typeof StartComposer>, 'inputRef'> & {
  people: string[];
}) {
  const mentionable = useChosen(people);

  return (
    <StartComposer
      draft='shared'
      inputRef={inputRef}
      mentionable={mentionable}
      people={people}
    />
  );
}
