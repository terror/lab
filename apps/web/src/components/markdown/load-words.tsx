import { cited } from '@lab/sdk/citations';
import type {
  PluginConfig,
  ReactiveIsland,
  ReactiveIslands,
} from '@pierre/words/react';
import type { ComponentType } from 'react';

import { Citation } from './citation';
import type { BlockProps } from './islands';
import { loadOnce } from './load-once';

type Modules = {
  blocks: string[];
  islands: ReactiveIslands;
  plugins: PluginConfig;
  words: typeof import('@pierre/words/react');
};

const cite: ReactiveIsland = {
  fallback: '',
  inline: true,
  render: ({ href, label }) =>
    typeof href === 'string' &&
    typeof label === 'string' &&
    cited(label, href) ? (
      <Citation href={href} site={label} />
    ) : null,
};

function block(Block: ComponentType<BlockProps>): ReactiveIsland {
  return {
    fallback: '',
    render: ({ code, isIncomplete }) =>
      typeof code === 'string' ? (
        <Block code={code} isIncomplete={isIncomplete === true} />
      ) : null,
  };
}

export const loadWords = loadOnce(async (): Promise<Modules> => {
  const [
    words,
    { createHighlightsPlugin },
    { default: dark },
    { default: light },
    { CardBlock },
    { DiagramBlock },
  ] = await Promise.all([
    import('@pierre/words/react'),
    import('@pierre/words/highlights'),
    import('@pierre/highlights/themes/github-dark-default'),
    import('@pierre/highlights/themes/github-light-default'),
    import('./cards/card-block'),
    import('./diagrams/diagram-block'),
  ]);

  const blocks = { card: block(CardBlock), mermaid: block(DiagramBlock) };

  return {
    blocks: Object.keys(blocks),
    islands: { ...blocks, cite },
    plugins: {
      code: createHighlightsPlugin({
        defaultColor: false,
        themes: { dark, light },
      }),
    },
    words,
  };
});
