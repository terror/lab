import { ChatNow } from '@/components/asks/chat-now';
import { Composer } from '@/components/composer/composer';
import { withQuotes } from '@/lib/chat/quotes';
import type { Attachment } from '@/lib/data/attachments';
import {
  abortConversation,
  conversationsQueryKey,
  sendMessage,
  settleDraft,
  useDraft,
} from '@/lib/data/conversations';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

export function AppComposer({
  conversationId,
  running,
  title,
}: {
  conversationId: number;
  running: boolean;
  title: string;
}) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useDraft(conversationId);
  const [attachments, setAttachments] = useState<Attachment[]>([]);

  const [blank] = useState(draft === '');
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (blank) {
      inputRef.current?.focus();
    }
  }, [blank]);

  const send = useMutation({
    meta: { inlineError: true },
    mutationFn: ({ content, sent }: { content: string; sent: Attachment[] }) =>
      sendMessage(conversationId, withQuotes([title], content), sent, false),
    onSuccess: (_, { content, sent }) => {
      settleDraft(conversationId, content);

      setAttachments((current) =>
        current.filter((attachment) => !sent.includes(attachment))
      );

      void queryClient.invalidateQueries({ queryKey: conversationsQueryKey });
    },
  });

  const stop = useMutation({
    mutationFn: () => abortConversation(conversationId),
  });

  return (
    <div className='mx-auto flex w-full max-w-3xl flex-col gap-2 px-4 pb-4'>
      <ChatNow id={conversationId} />
      <Composer
        attachments={attachments}
        draft={draft}
        error={send.error?.message}
        inputRef={inputRef}
        model={undefined}
        onAttachmentsChange={setAttachments}
        onDraftChange={(value) => {
          if (send.isError) {
            send.reset();
          }

          setDraft(value);
        }}
        onStop={() => !stop.isPending && stop.mutate()}
        onSubmit={(content) => send.mutate({ content, sent: attachments })}
        placeholder={`Change ${title}…`}
        running={running}
        submitting={send.isPending}
      />
    </div>
  );
}
