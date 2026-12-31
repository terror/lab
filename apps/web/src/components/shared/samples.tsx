import { SampleCard } from '@/components/ui/sample-card';
import { useDraft } from '@/lib/data/drafts';
import type { Sample } from '@/lib/data/samples';
import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';

export function Samples({
  children,
  draft: draftKey,
  leaving = false,
  onPick,
  samples,
}: {
  children?: ReactNode;
  draft: Parameters<typeof useDraft>[0];
  leaving?: boolean;
  onPick: () => void;
  samples: Sample[];
}) {
  const [draft, setDraft] = useDraft(draftKey);
  const away = leaving || draft !== '';

  return (
    <div
      className={cn(
        '@container animate-in transition-opacity duration-base fade-in',
        away && 'opacity-0'
      )}
      inert={away}
    >
      <ul
        aria-label='Samples'
        className='grid gap-2 @2xl:grid-cols-3 @2xl:gap-3'
      >
        {samples.map(({ prompt, ...sample }) => (
          <li key={sample.title} className='flex'>
            <SampleCard
              {...sample}
              onClick={() => {
                setDraft(prompt);
                onPick();
              }}
            />
          </li>
        ))}
      </ul>
      {children}
    </div>
  );
}
