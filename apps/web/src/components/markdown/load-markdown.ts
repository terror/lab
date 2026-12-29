import type { StreamdownProps } from 'streamdown';

import { citing } from './citation';
import { loadOnce } from './load-once';

type Modules = {
  components: StreamdownProps['components'];
  plugins: StreamdownProps['plugins'];
  remarkPlugins: StreamdownProps['remarkPlugins'];
  streamdown: typeof import('streamdown');
};

export const loadMarkdown = loadOnce(async (): Promise<Modules> => {
  const [
    streamdown,
    { createCodePlugin },
    { default: remarkBreaks },
    { CardBlock },
    { DiagramBlock },
  ] = await Promise.all([
    import('streamdown'),
    import('./code-plugin'),
    import('remark-breaks'),
    import('./cards/card-block'),
    import('./diagrams/diagram-block'),
  ]);

  return {
    components: { a: citing(streamdown.defaultComponents.a) },
    plugins: {
      code: createCodePlugin(),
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
});
