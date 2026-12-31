import { useQuoteMark } from '@/components/chat/quote-mark';
import { Composer } from '@/components/composer/composer';
import { withQuotes } from '@/lib/chat/quotes';
import { withSkill } from '@/lib/chat/skill';
import { useUnsentAttachments } from '@/lib/data/attachments';
import { useStartSide } from '@/lib/data/branches';
import { useOutgoingDraft } from '@/lib/data/drafts';
import type { ModelChoice } from '@/lib/data/models';
import { useUnsentSkill } from '@/lib/data/skills';
import { focusAtEnd } from '@/lib/focus';
import { useMediaQuery } from '@/lib/media';
import { useEffect, useRef, useState } from 'react';

export function SideStart({
  after,
  answer,
  id,
  model,
  onQuotesChange,
  onStarted,
  quotes,
}: {
  after: number;
  answer: string | undefined;
  id: number;
  model: ModelChoice | undefined;
  onQuotesChange: (quotes: string[]) => void;
  onStarted: (side: number) => void;
  quotes: string[];
}) {
  const [draft, setDraft] = useOutgoingDraft(`side:${after}`);
  const [attachments, setAttachments] = useUnsentAttachments(`side:${after}`);
  const [skill, setSkill] = useUnsentSkill(`side:${after}`);
  const [chosen, setChosen] = useState<ModelChoice>();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const touch = useMediaQuery('(pointer: coarse)');
  const start = useStartSide(id);

  useQuoteMark(answer, quotes);

  useEffect(() => {
    if (!touch) {
      focusAtEnd(inputRef.current);
    }
  }, [touch]);

  return (
    <>
      <div className='flex min-h-0 flex-1 items-center justify-center px-8'>
        <p className='max-w-xs text-center text-sm text-balance text-muted-foreground'>
          Lab knows this chat up to this answer. What you say here stays out of
          the main chat.
        </p>
      </div>
      <div className='px-4 pb-safe-4'>
        <Composer
          attachments={attachments}
          draft={draft}
          draftId={`side:${after}`}
          inputRef={inputRef}
          model={chosen ?? model}
          onAttachmentsChange={setAttachments}
          onDraftChange={setDraft}
          onModelChange={setChosen}
          onQuotesChange={onQuotesChange}
          onSkillChange={setSkill}
          onSubmit={(text) =>
            start.mutate(
              {
                after,
                attachments,
                content: withQuotes(quotes, withSkill(skill, text)),
                model: chosen,
                skill,
                text,
              },
              { onSuccess: onStarted }
            )
          }
          quotes={quotes}
          skill={skill}
          submitting={start.isPending}
        />
      </div>
    </>
  );
}
