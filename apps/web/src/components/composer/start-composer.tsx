import { type Speaker, useChosen } from '@/components/chat/speakers';
import { Composer } from '@/components/composer/composer';
import { useUnsentAttachments } from '@/lib/data/attachments';
import { settleDraft, useDraft } from '@/lib/data/drafts';
import { useChatModel } from '@/lib/data/models';
import { useStartChat } from '@/lib/data/start-chat';
import type { ComputerPlace } from '@lab/protocol/details';
import { type ComponentProps, type Ref, useState } from 'react';

export function StartComposer({
  background = false,
  draft: draftKey,
  inputRef,
  mentionable,
  people,
  placeholder,
  projectId,
  prompt,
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

  const [place, setPlace] = useState<ComputerPlace>();

  const target = { computer: place, people, projectId };

  const start = useStartChat(target);

  const behind = useStartChat({ ...target, background: true });

  const send = async (via: typeof start, content: string) => {
    try {
      await via.mutateAsync({
        attachments,
        content: prompt?.(content) ?? content,
        model,
      });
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
      computer={
        people === undefined && prompt === undefined
          ? { onChange: setPlace, value: place ?? 'cloud' }
          : undefined
      }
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
