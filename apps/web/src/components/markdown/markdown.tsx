import { usePreference } from '@/lib/data/preferences';
import { useMoment } from '@/lib/feel/moment';
import { Suspense, useState } from 'react';

import { usePrepared } from './prepared';
import { Words } from './words';

export function Markdown({
  children,
  streaming,
}: {
  children: string;
  streaming: boolean;
}) {
  const [lineNumbers] = usePreference('lineNumbers');
  const [streamed] = useState(streaming);
  const caret = useMoment('chat.caret').on;
  const prepared = usePrepared();

  return (
    <div
      className='contents'
      data-slot='markdown'
      data-streaming={streamed && caret ? streaming : undefined}
      ref={prepared}
    >
      <Suspense
        fallback={<div className='whitespace-pre-wrap'>{children}</div>}
      >
        <Words lineNumbers={lineNumbers} streaming={streaming}>
          {children}
        </Words>
      </Suspense>
    </div>
  );
}
