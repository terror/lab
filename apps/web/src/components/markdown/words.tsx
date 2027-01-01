import { use } from 'react';

import { hooks } from './hooks';
import { toIslands } from './islands';
import { loadWords } from './load-words';
import { withMaths } from './maths';

const tags = [
  'b',
  'blockquote',
  'br',
  'center',
  'details',
  'div',
  'em',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'i',
  'ins',
  'kbd',
  'li',
  'mark',
  'ol',
  'p',
  'pre',
  's',
  'strong',
  'sub',
  'summary',
  'sup',
  'table',
  'tbody',
  'td',
  'th',
  'thead',
  'tr',
  'u',
  'ul',
];

const allowedHtml = Object.fromEntries(tags.map((tag) => [tag, []]));

export function Words({
  children,
  lineNumbers,
  streaming,
}: {
  children: string;
  lineNumbers: boolean;
  streaming: boolean;
}) {
  const { blocks, islands, plugins, words } = use(loadWords());

  return (
    <words.Markdown
      allowedHtml={allowedHtml}
      animated
      cjk
      components={hooks}
      isAnimating={streaming}
      islands={islands}
      lineNumbers={lineNumbers}
      math
      plugins={plugins}
    >
      {toIslands(withMaths(children), { blocks, streaming })}
    </words.Markdown>
  );
}
