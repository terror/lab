import { cited } from '@/lib/chat/citations';
import type {
  PluginConfig,
  ReactiveIsland,
  ReactiveIslands,
} from '@pierre/words/react';
import type { ComponentType } from 'react';
import type { CustomRendererProps } from 'streamdown';

import { Citation } from './citation';
import { loadOnce } from './load-once';

type Modules = {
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

function block(
  Block: ComponentType<CustomRendererProps>,
  language: string
): ReactiveIsland {
  return {
    fallback: '',
    render: ({ code, isIncomplete }) =>
      typeof code === 'string' ? (
        <Block
          code={code}
          isIncomplete={isIncomplete === true}
          language={language}
        />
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
    import('@pierre/highlights/themes/github-dark'),
    import('@pierre/highlights/themes/github-light'),
    import('./cards/card-block'),
    import('./diagrams/diagram-block'),
  ]);

  return {
    islands: {
      card: block(CardBlock, 'card'),
      cite,
      mermaid: block(DiagramBlock, 'mermaid'),
    },
    plugins: {
      code: createHighlightsPlugin({
        defaultColor: false,
        themes: { dark, light },
      }),
    },
    words,
  };
});
