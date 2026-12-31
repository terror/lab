import { useQuoteMark } from '@/components/chat/quote-mark';
import { Composer } from '@/components/composer/composer';
import { withQuotes } from '@/lib/chat/quotes';
import { withSkill } from '@/lib/chat/skill';
import { useStartSide } from '@/lib/data/branches';
import type { ModelChoice } from '@/lib/data/models';
import { useUnsentMessage } from '@/lib/data/unsent-message';
import { focusAtEnd } from '@/lib/focus';
import { useTouch } from '@/lib/media';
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
  const unsent = useUnsentMessage(`side:${after}`);
  const [chosen, setChosen] = useState<ModelChoice>();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const touch = useTouch();
  const start = useStartSide(id);

  const { attachments, skill } = unsent;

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
          {...unsent}
          inputRef={inputRef}
          model={chosen ?? model}
          onModelChange={setChosen}
          onQuotesChange={onQuotesChange}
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
          submitting={start.isPending}
        />
      </div>
    </>
  );
}
