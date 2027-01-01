import { renderWithQuery, stubPreferences } from '@/test/helpers';
import { beforeAll, expect, test } from 'vitest';
import { page } from 'vitest/browser';
import '@/index.css';

import { loadWords } from './load-words';
import { Markdown } from './markdown';

beforeAll(async () => {
  await loadWords();
});

test('only new text fades in as a reply grows', async () => {
  stubPreferences();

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
  stubPreferences();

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
  stubPreferences();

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
  stubPreferences();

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
      ['DIV', null, 'group', 'Table', '0'],
    ]);
});

test('raw HTML keeps its formatting but nothing that could do harm', async () => {
  stubPreferences();

  const { screen } = await renderWithQuery(
    <Markdown streaming={false}>
      {
        '<div onclick="foo" style="color: red"><b id="foo">bar</b></div>\n\n<h2 id="foo">bob</h2>\n\n<script>foo</script>\n\n<img src="foo" onerror="foo"><a href="javascript:foo">baz</a>'
      }
    </Markdown>
  );

  await expect
    .poll(
      () => screen.container.querySelector('[data-markdown=root]')?.innerHTML
    )
    .toBe(
      '<div><b>bar</b></div>\n<h2 data-markdown="h2">bob</h2>\n<p data-markdown="p">baz</p>\n'
    );
});

test('a link that isn’t safe to open doesn’t look like one', async () => {
  stubPreferences();

  const { screen } = await renderWithQuery(
    <Markdown streaming={false}>
      {'[foo](javascript:foo) [bar](https://bar.com)'}
    </Markdown>
  );

  await expect
    .poll(() =>
      [...screen.container.querySelectorAll('a')].map((link) => [
        link.getAttribute('href'),
        getComputedStyle(link).textDecorationLine,
      ])
    )
    .toEqual([
      [null, 'none'],
      ['https://bar.com', 'underline'],
    ]);
});

test('a picture that can’t load says so', async () => {
  stubPreferences();

  const { screen } = await renderWithQuery(
    <Markdown streaming={false}>![foo](/bar)</Markdown>
  );

  await expect
    .poll(() => {
      const picture = screen.container.querySelector('[data-picture]');

      return picture && getComputedStyle(picture, '::after').content;
    })
    .toBe('"Image not available"');
});

test('a picture that failed stays hidden as the reply grows', async () => {
  stubPreferences();

  const said = () => {
    const picture = screen.container.querySelector('[data-picture]');
    const image = picture?.querySelector('img');

    return (
      picture &&
      image && [
        getComputedStyle(image).display,
        getComputedStyle(picture, '::after').content,
      ]
    );
  };

  const { screen } = await renderWithQuery(
    <Markdown streaming>![foo](/bar)</Markdown>
  );

  await expect.poll(said).toEqual(['none', '"Image not available"']);

  await screen.rerender(<Markdown streaming>![foo](/bar) baz</Markdown>);
  await screen.rerender(
    <Markdown streaming={false}>![foo](/bar) baz</Markdown>
  );

  await expect.element(screen.getByText('baz')).toBeVisible();
  await expect.poll(said).toEqual(['none', '"Image not available"']);
});

test('wide tables and formulas scroll inside the page on a phone', async () => {
  await page.viewport(390, 844);
  stubPreferences();

  const row = '| foo '.repeat(20);

  const { screen } = await renderWithQuery(
    <Markdown streaming={false}>
      {`${row}|\n${'| --- '.repeat(20)}|\n${row}|\n\n$$${'x+'.repeat(200)}x$$`}
    </Markdown>
  );

  await expect
    .poll(() =>
      [...screen.container.querySelectorAll('[role=group]')].map((scroller) => [
        scroller.getAttribute('aria-label'),
        scroller.scrollWidth > scroller.clientWidth,
      ])
    )
    .toEqual([
      ['Table', true],
      ['Formula', true],
    ]);

  expect(document.documentElement.scrollWidth).toBe(390);
});

test('selected text leaves out the buttons', async () => {
  stubPreferences();

  const { screen } = await renderWithQuery(
    <Markdown streaming={false}>
      {'```\nfoo\n```\n\n| bar |\n| --- |\n| baz |'}
    </Markdown>
  );

  await expect.element(screen.getByText('baz')).toBeVisible();

  getSelection()?.selectAllChildren(screen.container);

  expect(getSelection()?.toString()).toBe('foo\nbar\nbaz');
});
