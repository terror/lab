import '@/index.css';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';

import { pictures } from './pictures';

test.each(['doors', 'folder'])(
  'every label of the %s picture fits on one line on a phone',
  async (name) => {
    const Picture = pictures[name];

    const screen = await render(
      <div style={{ width: 342 }}>
        {Picture && (
          <Picture source={'| foo | bar |\n| --- | --- |\n| baz | qux |'} />
        )}
      </div>
    );

    await document.fonts.ready;

    const lines = [
      ...screen.container.querySelectorAll<HTMLElement>('span.absolute'),
    ].map((label) => [
      label.textContent,
      Math.round(
        label.getBoundingClientRect().height /
          Number.parseFloat(getComputedStyle(label).lineHeight)
      ),
    ]);

    expect(lines.filter(([, count]) => count !== 1)).toEqual([]);
  }
);
