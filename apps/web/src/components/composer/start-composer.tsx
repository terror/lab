import { Composer } from '@/components/composer/composer';
import type { Attachment } from '@/lib/data/attachments';
import { settleDraft, useDraft, useStartChat } from '@/lib/data/conversations';
import { useChatModel } from '@/lib/data/models';
import { type Ref, useState } from 'react';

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
  const [attachments, setAttachments] = useState<Attachment[]>([]);

  const start = useStartChat({ people, projectId });

  const behind = useStartChat({ background: true, people, projectId });

  const send = async (via: typeof start, content: string) => {
    start.reset();
    behind.reset();

    return via
      .mutateAsync({ attachments, content: prompt(content), model })
      .then(
        () => {
          settleDraft(draftKey, content);

          return true;
        },
        () => false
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
        background
          ? async (content) => {
              if (await send(behind, content)) {
                setAttachments((current) =>
                  current.filter(
                    (attachment) => !attachments.includes(attachment)
                  )
                );
              }
            }
          : undefined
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
