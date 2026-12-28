import { splitMentions } from '@lab/protocol/mentions';
import type { Ref } from 'react';

export function DraftMarks({
  ref,
  text,
}: {
  ref: Ref<HTMLDivElement>;
  text: string;
}) {
  return (
    <div
      ref={ref}
      aria-hidden='true'
      className='pointer-events-none absolute inset-0 overflow-y-auto px-5 pt-4 pb-2 leading-snug wrap-break-word whitespace-pre-wrap text-transparent select-none'
      data-slot='draft-marks'
    >
      {splitMentions(text).map((part, index) =>
        part.mention ? (
          <span
            key={index}
            className='-mx-0.5 rounded-sm bg-status-live-wash px-0.5'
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
