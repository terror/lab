import { Composer } from '@/components/composer/composer';
import { withSkill } from '@/lib/chat/skill';
import { type Speaker, useChosen } from '@/lib/chat/speakers';
import {
  settleAttachments,
  useUnsentAttachments,
} from '@/lib/data/attachments';
import { type DraftId, settleDraft, useOutgoingDraft } from '@/lib/data/drafts';
import { useChatModel } from '@/lib/data/models';
import { settleSkill, useUnsentSkill } from '@/lib/data/skills';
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
  draft: DraftId;
  inputRef?: Ref<HTMLTextAreaElement>;
  mentionable?: Speaker[];
  people?: string[];
  placeholder?: string;
  projectId?: number;
  prompt?: (content: string) => string;
}) {
  const [draft, setDraft] = useOutgoingDraft(draftKey);
  const [model, setModel] = useChatModel();
  const [attachments, setAttachments] = useUnsentAttachments(draftKey);
  const [skill, setSkill] = useUnsentSkill(draftKey);

  const [place, setPlace] = useState<ComputerPlace>();

  const own = people === undefined && prompt === undefined;

  const target = { computer: place, draft: draftKey, people, projectId };

  const start = useStartChat(target);

  const behind = useStartChat({ ...target, background: true });

  const send = async (via: typeof start, content: string) => {
    try {
      await via.mutateAsync({
        attachments,
        content: prompt?.(content) ?? withSkill(skill, content),
        model,
      });
    } catch {
      return;
    }

    settleDraft(draftKey, content);
    settleAttachments(draftKey, attachments);
    settleSkill(draftKey, skill);
  };

  return (
    <Composer
      attachments={attachments}
      computer={
        own ? { onChange: setPlace, value: place ?? 'cloud' } : undefined
      }
      draft={draft}
      draftId={draftKey}
      inputRef={inputRef}
      model={model}
      onAttachmentsChange={setAttachments}
      onBackground={
        background ? (content) => void send(behind, content) : undefined
      }
      onDraftChange={setDraft}
      onModelChange={setModel}
      onSkillChange={own ? setSkill : undefined}
      onSubmit={(content) => void send(start, content)}
      people={mentionable}
      placeholder={placeholder}
      shared={people !== undefined}
      skill={skill}
      starters={own}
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
