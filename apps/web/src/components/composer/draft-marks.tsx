import { cn } from '@/lib/utils';
import { splitMentions } from '@lab/protocol/mentions';
import type { Ref } from 'react';

export function DraftMarks({
  labels,
  ref,
  text,
}: {
  labels: ReadonlyMap<string, string | undefined>;
  ref: Ref<HTMLDivElement>;
  text: string;
}) {
  return (
    <div
      ref={ref}
      aria-hidden='true'
      className='pointer-events-none absolute inset-0 overflow-y-auto px-5 pt-4 pb-2 leading-snug wrap-break-word whitespace-pre-wrap text-transparent select-none bidi-plaintext'
      data-slot='draft-marks'
    >
      {splitMentions(text, [...labels.keys()]).map((part, index) =>
        part.name !== undefined && labels.has(part.name) ? (
          <span
            key={index}
            className={cn(
              '-mx-0.5 rounded-sm bg-status-live-wash px-0.5',
              labels.get(part.name),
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
