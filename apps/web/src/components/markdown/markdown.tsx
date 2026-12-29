import { usePreference } from '@/lib/data/preferences';
import { useMoment } from '@/lib/feel/moment';
import { Suspense, use, useEffect, useRef, useState } from 'react';
import type { StreamdownProps } from 'streamdown';

import { loadMarkdown } from './load-markdown';

const linkSafety = { enabled: false };

const scrollable = [
  ['[data-streamdown=code-block-body]', 'Code'],
  [
    '[data-streamdown=table-wrapper] > div:has(> [data-streamdown=table])',
    'Table',
  ],
] as const;

function labelScrollers(root: HTMLElement) {
  for (const [selector, label] of scrollable) {
    for (const scroller of root.querySelectorAll(
      `${selector}:not([tabindex])`
    )) {
      scroller.setAttribute('aria-label', label);
      scroller.setAttribute('role', 'group');
      scroller.setAttribute('tabindex', '0');
    }
  }
}

function useScrollers() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = ref.current;

    if (!root) {
      return undefined;
    }

    labelScrollers(root);

    const observer = new MutationObserver(() => labelScrollers(root));

    observer.observe(root, { childList: true, subtree: true });

    return () => observer.disconnect();
  }, []);

  return ref;
}

function Streamdown(props: StreamdownProps) {
  const { components, plugins, remarkPlugins, streamdown } =
    use(loadMarkdown());

  return (
    <streamdown.Streamdown
      components={components}
      linkSafety={linkSafety}
      plugins={plugins}
      remarkPlugins={remarkPlugins}
      {...props}
    />
  );
}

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
  const scrollers = useScrollers();

  return (
    <div className='contents' ref={scrollers}>
      <Suspense
        fallback={<div className='whitespace-pre-wrap'>{children}</div>}
      >
        <Streamdown
          animated={
            streaming && { animation: 'fadeIn', duration: 240, sep: 'word' }
          }
          data-streaming={streamed && caret ? streaming : undefined}
          isAnimating={streaming}
          lineNumbers={lineNumbers}
          parseIncompleteMarkdown={streaming}
        >
          {children}
        </Streamdown>
      </Suspense>
    </div>
  );
}
