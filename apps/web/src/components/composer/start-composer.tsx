import { Composer } from '@/components/composer/composer';
import { withSkill } from '@/lib/chat/skill';
import { useChosen } from '@/lib/chat/speakers';
import type { DraftId } from '@/lib/data/drafts';
import { useChatModel } from '@/lib/data/models';
import { useStartChat } from '@/lib/data/start-chat';
import { settleMessage, useUnsentMessage } from '@/lib/data/unsent-message';
import type { ComputerPlace } from '@lab/protocol/details';
import { type Ref, useState } from 'react';

export function StartComposer({
  background = false,
  draft,
  inputRef,
  onStart,
  people,
  placeholder,
  projectId,
  prompt,
  temporary,
}: {
  background?: boolean;
  draft: DraftId;
  inputRef?: Ref<HTMLTextAreaElement>;
  onStart?: (id: number) => void;
  people?: string[];
  placeholder?: string;
  projectId?: number;
  prompt?: (content: string) => string;
  temporary?: true;
}) {
  const unsent = useUnsentMessage(draft);
  const [model, setModel] = useChatModel();
  const chosen = useChosen(people ?? []);

  const [place, setPlace] = useState<ComputerPlace>();

  const own =
    people === undefined && prompt === undefined && temporary === undefined;

  const target = { computer: place, draft, people, projectId, temporary };

  const start = useStartChat(target);

  const behind = useStartChat({ ...target, background: true });

  const { attachments, onSkillChange, skill } = unsent;

  const send = async (via: typeof start, content: string) => {
    const id = await via
      .mutateAsync({
        attachments,
        content: prompt?.(content) ?? withSkill(skill, content),
        model,
      })
      .catch(() => undefined);

    if (id === undefined) {
      return;
    }

    settleMessage(draft, { attachments, content, skill });
    onStart?.(id);
  };

  return (
    <Composer
      {...unsent}
      computer={
        own ? { onChange: setPlace, value: place ?? 'cloud' } : undefined
      }
      inputRef={inputRef}
      model={model}
      onBackground={
        background ? (content) => void send(behind, content) : undefined
      }
      onModelChange={setModel}
      onSkillChange={own ? onSkillChange : undefined}
      onSubmit={(content) => void send(onStart ? behind : start, content)}
      people={people && chosen}
      placeholder={placeholder}
      starters={own}
      submitting={start.isPending || behind.isPending}
    />
  );
}
