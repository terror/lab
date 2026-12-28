import type { Speaker } from '@/components/chat/speakers';
import { cn } from '@/lib/utils';
import { splitMentions } from '@lab/protocol/mentions';
import type { Ref } from 'react';

export function DraftMarks({
  people,
  ref,
  text,
}: {
  people: readonly Speaker[];
  ref: Ref<HTMLDivElement>;
  text: string;
}) {
  const washes = new Map(
    people.map(({ label, name, tone }) => [label ?? name, tone?.wash])
  );

  return (
    <div
      ref={ref}
      aria-hidden='true'
      className='pointer-events-none absolute inset-0 overflow-y-auto px-5 pt-4 pb-2 leading-snug wrap-break-word whitespace-pre-wrap text-transparent select-none'
      data-slot='draft-marks'
    >
      {splitMentions(text, [...washes.keys()]).map((part, index) =>
        part.name ? (
          <span
            key={index}
            className={cn(
              '-mx-0.5 rounded-sm bg-status-live-wash px-0.5',
              washes.get(part.name),
              'text-transparent'
            )}
          >
            {part.text}
          </span>
        ) : (
          part.text
        )
      )}
      {'\u200b'}
    </div>
  );
}
