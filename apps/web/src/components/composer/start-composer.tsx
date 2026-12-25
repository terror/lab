import { Composer } from '@/components/composer/composer';
import { useUnsentAttachments } from '@/lib/data/attachments';
import { settleDraft, useDraft, useStartChat } from '@/lib/data/conversations';
import { useChatModel } from '@/lib/data/models';
import type { Ref } from 'react';

export function StartComposer({
  background = false,
  draft: draftKey,
  inputRef,
  people,
  placeholder,
  projectId,
  prompt = (content) => content,
}: {
  background?: boolean;
  draft: Parameters<typeof useDraft>[0];
  inputRef?: Ref<HTMLTextAreaElement>;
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
    start.reset();
    behind.reset();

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
      error={(start.error ?? behind.error)?.message}
      inputRef={inputRef}
      model={model}
      onAttachmentsChange={setAttachments}
      onBackground={
        background ? (content) => void send(behind, content) : undefined
      }
      onDraftChange={(value) => {
        if (start.isError) {
          start.reset();
        }

        if (behind.isError) {
          behind.reset();
        }

        setDraft(value);
      }}
      onModelChange={setModel}
      onSubmit={(content) => void send(start, content)}
      placeholder={placeholder}
      submitting={start.isPending || behind.isPending}
    />
  );
}
