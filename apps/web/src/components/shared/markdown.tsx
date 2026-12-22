import { citing } from '@/components/shared/citation';
import { usePreference } from '@/lib/data/preferences';
import { useMoment } from '@/lib/feel/moment';
import { useDark } from '@/lib/feel/theme';
import { Suspense, use, useEffect, useRef, useState } from 'react';
import type { DiagramPlugin, StreamdownProps } from 'streamdown';

type Modules = {
  components: StreamdownProps['components'];
  plugins: Record<'dark' | 'light', StreamdownProps['plugins']>;
  remarkPlugins: StreamdownProps['remarkPlugins'];
  streamdown: typeof import('streamdown');
};

type Loading = Promise<Modules> & { status?: 'fulfilled'; value?: Modules };

let loading: Loading | undefined;

function diagrams(theme: 'dark' | 'neutral'): DiagramPlugin {
  return {
    getMermaid: (config) => ({
      initialize: () => undefined,
      render: async (id, source) => {
        const { default: renderer } = await import('mermaid');

        renderer.initialize({
          ...config,
          securityLevel: 'strict',
          startOnLoad: false,
          theme,
        });

        return renderer.render(id, source);
      },
    }),
    language: 'mermaid',
    name: 'mermaid',
    type: 'diagram',
  };
}

export function loadMarkdown(): Promise<Modules> {
  if (loading) {
    return loading;
  }

  const started: Loading = Promise.all([
    import('streamdown'),
    import('@streamdown/code'),
    import('remark-breaks'),
    import('@/components/cards/card-block'),
  ]).then(
    ([streamdown, { code }, { default: remarkBreaks }, { CardBlock }]) => {
      const renderers = [{ component: CardBlock, language: 'card' }];

      const modules: Modules = {
        components: { a: citing(streamdown.defaultComponents.a) },
        plugins: {
          dark: { code, mermaid: diagrams('dark'), renderers },
          light: { code, mermaid: diagrams('neutral'), renderers },
        },
        remarkPlugins: [
          ...Object.values(streamdown.defaultRemarkPlugins),
          remarkBreaks,
        ],
        streamdown,
      };

      started.status = 'fulfilled';
      started.value = modules;

      return modules;
    },
    (error: unknown) => {
      loading = undefined;

      throw error;
    }
  );

  loading = started;

  return started;
}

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
  const dark = useDark();

  return (
    <streamdown.Streamdown
      components={components}
      linkSafety={linkSafety}
      plugins={plugins[dark ? 'dark' : 'light']}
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
