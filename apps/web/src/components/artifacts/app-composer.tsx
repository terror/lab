import { ChatNow } from '@/components/asks/chat-now';
import { Composer } from '@/components/composer/composer';
import { useChatComposer } from '@/lib/chat/chat-composer';
import { useNewChat } from '@/lib/chat/new-chat';
import { askLab } from '@lab/protocol/mentions';
import { useEffect, useState } from 'react';

export function AppComposer({
  conversationId,
  pointed,
  running,
  shared,
  title,
}: {
  conversationId: number;
  pointed: number;
  running: boolean;
  shared: boolean;
  title: string;
}) {
  const { composer, send } = useChatComposer(
    conversationId,
    title,
    shared ? askLab : undefined
  );
  const { attachments, draft, inputRef, onSkillChange, quotes } = composer;

  const newChat = useNewChat();

  const skill = shared ? undefined : composer.skill;

  const [blank] = useState(draft === '');

  useEffect(() => {
    if (blank || pointed > 0) {
      inputRef.current?.focus();
    }
  }, [blank, inputRef, pointed]);

  return (
    <div className='mx-auto flex w-full max-w-3xl flex-col gap-2 px-4 pb-safe-4'>
      <ChatNow id={conversationId} />
      <Composer
        {...composer}
        commandContext={{ conversationId, newChat }}
        model={undefined}
        onSubmit={(content) => send({ attachments, content, quotes, skill })}
        onSkillChange={shared ? undefined : onSkillChange}
        othersHere={shared}
        placeholder={`Change ${title}…`}
        running={running}
        skill={skill}
      />
    </div>
  );
}
