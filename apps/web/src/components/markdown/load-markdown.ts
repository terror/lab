import type { StreamdownProps } from 'streamdown';

import { citing } from './citation';

type Modules = {
  components: StreamdownProps['components'];
  plugins: StreamdownProps['plugins'];
  remarkPlugins: StreamdownProps['remarkPlugins'];
  streamdown: typeof import('streamdown');
};

type Loading = Promise<Modules> & { status?: 'fulfilled'; value?: Modules };

let loading: Loading | undefined;

export function loadMarkdown(): Promise<Modules> {
  if (loading) {
    return loading;
  }

  const started: Loading = Promise.all([
    import('streamdown'),
    import('@streamdown/code'),
    import('remark-breaks'),
    import('@/components/markdown/cards/card-block'),
    import('@/components/markdown/diagrams/diagram-block'),
  ]).then(
    ([
      streamdown,
      { code },
      { default: remarkBreaks },
      { CardBlock },
      { DiagramBlock },
    ]) => {
      const modules: Modules = {
        components: { a: citing(streamdown.defaultComponents.a) },
        plugins: {
          code,
          renderers: [
            { component: CardBlock, language: 'card' },
            { component: DiagramBlock, language: 'mermaid' },
          ],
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
