import { use } from 'react';

import { toIslands } from './islands';
import { loadWords } from './load-words';
import { withMaths } from './maths';

const allowedHtml = {
  br: [],
  details: ['open'],
  kbd: [],
  mark: [],
  sub: [],
  summary: [],
  sup: [],
};

export function Words({
  children,
  streaming,
  ...props
}: {
  children: string;
  'data-streaming': boolean | undefined;
  lineNumbers: boolean;
  streaming: boolean;
}) {
  const { islands, plugins, words } = use(loadWords());

  return (
    <words.Markdown
      allowedHtml={allowedHtml}
      animated
      isAnimating={streaming}
      islands={islands}
      math
      plugins={plugins}
      {...props}
    >
      {toIslands(withMaths(children, '$'), streaming)}
    </words.Markdown>
  );
}
