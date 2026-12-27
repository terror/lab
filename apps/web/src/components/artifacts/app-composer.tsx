import { ChatNow } from '@/components/asks/chat-now';
import { Composer } from '@/components/composer/composer';
import { useChatComposer } from '@/lib/chat/chat-composer';
import { useEffect, useState } from 'react';

export function AppComposer({
  conversationId,
  running,
  title,
}: {
  conversationId: number;
  running: boolean;
  title: string;
}) {
  const { composer, send } = useChatComposer(conversationId, title);
  const { attachments, draft, inputRef, quotes } = composer;

  const [blank] = useState(draft === '');

  useEffect(() => {
    if (blank) {
      inputRef.current?.focus();
    }
  }, [blank, inputRef]);

  return (
    <div className='mx-auto flex w-full max-w-3xl flex-col gap-2 px-4 pb-safe-4'>
      <ChatNow id={conversationId} />
      <Composer
        {...composer}
        model={undefined}
        onSubmit={(content) =>
          send({ attachments, content, quotes, steer: false })
        }
        placeholder={`Change ${title}…`}
        running={running}
      />
    </div>
  );
}
