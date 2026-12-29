import { renderWithQuery, stubPreferences } from '@/test/helpers';
import { expect, test } from 'vitest';
import '@/index.css';

import { Markdown } from './markdown';

test('only new text fades in as a reply grows', async () => {
  stubPreferences({ words: true });

  const { screen } = await renderWithQuery(<Markdown streaming>foo</Markdown>);

  await expect
    .poll(
      () => screen.container.querySelector('[data-markdown=root]')?.innerHTML
    )
    .toBe('<p data-markdown="p">foo</p>\n');

  const faded: string[] = [];

  screen.container.addEventListener(
    'animationstart',
    ({ animationName, target }) => {
      if (animationName === 'words-fade-in' && target instanceof HTMLElement) {
        faded.push(target.innerText);
      }
    }
  );

  await screen.rerender(<Markdown streaming>foo bar</Markdown>);

  await expect.poll(() => faded).toEqual([' bar']);
});

test('cards, diagrams, and citations render inside a reply', async () => {
  stubPreferences({ words: true });

  const { screen } = await renderWithQuery(
    <Markdown streaming={false}>
      {
        'foo[bar.com](https://bar.com/a)\n\n```card\nbaz\n```\n\n```mermaid\nflowchart LR\n  bob --> qux\n```'
      }
    </Markdown>
  );

  await expect
    .element(screen.getByRole('link', { name: 'bar.com' }))
    .toHaveAttribute('data-slot', 'citation');

  await expect.element(screen.getByText('baz')).toBeVisible();

  await expect
    .poll(() => screen.container.querySelector('svg .node rect'), {
      timeout: 10_000,
    })
    .not.toBeNull();
});

test('formulas are drawn', async () => {
  stubPreferences({ words: true });

  const { screen } = await renderWithQuery(
    <Markdown streaming={false}>{'foo \\(x\\)\n\n\\[y\\]'}</Markdown>
  );

  await expect
    .poll(() =>
      [...screen.container.querySelectorAll('[data-markdown^=math]')].map(
        (formula) => formula.getAttribute('data-markdown')
      )
    )
    .toEqual(['math', 'math-display']);
});

test('links open in a new tab, and code and tables scroll from the keyboard', async () => {
  stubPreferences({ words: true });

  const text =
    '[foo](https://foo.com)\n\n```ts\nbar\n```\n\n| baz |\n| --- |\n| bob |';

  const { screen } = await renderWithQuery(
    <Markdown streaming>{text}</Markdown>
  );

  await expect.element(screen.getByText('bob')).toBeVisible();

  await screen.rerender(<Markdown streaming>{`${text}\n| qux |`}</Markdown>);

  await expect.element(screen.getByText('qux')).toBeVisible();

  await expect
    .poll(() =>
      [...screen.container.querySelectorAll('[target], [tabindex]')].map(
        (element) => [
          element.tagName,
          element.getAttribute('target'),
          element.getAttribute('role'),
          element.getAttribute('aria-label'),
          element.getAttribute('tabindex'),
        ]
      )
    )
    .toEqual([
      ['A', '_blank', null, null, null],
      ['PRE', null, 'group', 'Code', '0'],
      ['TABLE', null, null, 'Table', '0'],
    ]);
});
