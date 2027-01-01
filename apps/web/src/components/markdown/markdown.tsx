import { useFlag } from '@/lib/data/flags';
import { usePreference } from '@/lib/data/preferences';
import { useMoment } from '@/lib/feel/moment';
import {
  Suspense,
  use,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { StreamdownProps } from 'streamdown';

import { loadMarkdown } from './load-markdown';
import { loadMaths } from './load-maths';
import { withMaths } from './maths';
import { usePaced } from './pace';
import { Words } from './words';

const linkSafety = { enabled: false };

const scrollable = [
  ['[data-streamdown=code-block-body]', 'Code'],
  [
    '[data-streamdown=table-wrapper] > div:has(> [data-streamdown=table])',
    'Table',
  ],
  ['[data-markdown=code-block] pre', 'Code'],
  ['[data-markdown=table]', 'Table'],
  ['.katex-display', 'Formula'],
] as const;

function openInNewTab(root: HTMLElement) {
  for (const link of root.querySelectorAll(
    'a[data-markdown=a][href^=http]:not([target])'
  )) {
    link.setAttribute('rel', 'noreferrer');
    link.setAttribute('target', '_blank');
  }
}

function labelScrollers(root: HTMLElement) {
  for (const [selector, label] of scrollable) {
    for (const scroller of root.querySelectorAll(
      `${selector}:not([tabindex])`
    )) {
      scroller.setAttribute('aria-label', label);

      if (!(scroller instanceof HTMLTableElement)) {
        scroller.setAttribute('role', 'group');
      }

      scroller.setAttribute('tabindex', '0');
    }
  }
}

function followLanguage(root: HTMLElement) {
  for (const item of root.querySelectorAll('li:not([dir])')) {
    item.setAttribute('dir', 'auto');
  }
}

function prepare(root: HTMLElement) {
  followLanguage(root);
  labelScrollers(root);
  openInNewTab(root);
}

function usePrepared() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = ref.current;

    if (!root) {
      return undefined;
    }

    prepare(root);

    const observer = new MutationObserver(() => prepare(root));

    observer.observe(root, {
      attributeFilter: ['dir', 'tabindex', 'target'],
      childList: true,
      subtree: true,
    });

    return () => observer.disconnect();
  }, []);

  return ref;
}

function Streamdown({
  children,
  ...props
}: StreamdownProps & { children: string }) {
  const { components, plugins, remarkPlugins, streamdown } =
    use(loadMarkdown());

  const text = withMaths(usePaced(children, props.isAnimating ?? false), '$$');

  const formulas = useDeferredValue(text.includes('$$'), false);

  const math = formulas ? use(loadMaths()) : undefined;

  const extended = useMemo(
    () => (math ? { ...plugins, math } : plugins),
    [math, plugins]
  );

  return (
    <streamdown.Streamdown
      components={components}
      linkSafety={linkSafety}
      plugins={extended}
      remarkPlugins={remarkPlugins}
      tableMaxHeight='none'
      {...props}
    >
      {text}
    </streamdown.Streamdown>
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
  const prepared = usePrepared();
  const [words] = useFlag('words');

  const shared = {
    'data-streaming': streamed && caret ? streaming : undefined,
    lineNumbers,
  };

  return (
    <div className='contents' data-slot='markdown' ref={prepared}>
      <Suspense
        fallback={<div className='whitespace-pre-wrap'>{children}</div>}
      >
        {words ? (
          <Words streaming={streaming} {...shared}>
            {children}
          </Words>
        ) : (
          <Streamdown
            animated={
              streaming && { animation: 'fadeIn', duration: 240, sep: 'word' }
            }
            isAnimating={streaming}
            parseIncompleteMarkdown={streaming}
            {...shared}
          >
            {children}
          </Streamdown>
        )}
      </Suspense>
    </div>
  );
}
