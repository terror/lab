import { Button } from '@/components/ui/button';

import { type Question, questions } from './questions';

export function Suggestions({
  left,
  onPick,
  onPoint,
}: {
  left: Question[];
  onPick: (question: Question, from: DOMRect) => void;
  onPoint: (question: Element | undefined) => void;
}) {
  return (
    <div className='text-center'>
      {left.length > 0 && (
        <fieldset className='flex flex-wrap justify-center gap-2 pt-2'>
          <legend className='sr-only'>Questions to ask</legend>
          {left.map((question) => (
            <Button
              key={question}
              className='h-11 rounded-card px-4'
              onBlur={() => onPoint(undefined)}
              onClick={({ currentTarget }) =>
                onPick(question, currentTarget.getBoundingClientRect())
              }
              onFocus={({ currentTarget }) => onPoint(currentTarget)}
              onMouseEnter={({ currentTarget }) => onPoint(currentTarget)}
              onMouseLeave={() => onPoint(undefined)}
              variant='secondary'
            >
              {questions[question]}
            </Button>
          ))}
        </fieldset>
      )}
      <p className='pt-8 text-sm text-muted-foreground'>
        {left.length > 0
          ? 'Or scroll. The whole chat is here.'
          : 'That was every question on this page.'}
      </p>
    </div>
  );
}
