import { emulateTouch, renderWithQuery, stubPreferences } from '@/test/helpers';
import { expect, test } from 'vitest';
import '@/index.css';

import { Markdown } from './markdown';

test('mermaid diagrams follow theme switches', async () => {
  stubPreferences();

  const { screen } = await renderWithQuery(
    <Markdown streaming={false}>
      {'```mermaid\nflowchart LR\n  foo --> bar\n```'}
    </Markdown>
  );

  const fill = () => {
    const node = screen.container.querySelector('svg .node rect');

    return node ? getComputedStyle(node).fill : undefined;
  };

  await expect.poll(fill, { timeout: 10_000 }).toBe('rgb(255, 255, 255)');

  document.documentElement.classList.add('dark');

  await expect.poll(fill, { timeout: 10_000 }).toBe('rgb(43, 43, 43)');
});

test('a streaming reply ends in a pulsing caret that fades once it finishes', async () => {
  stubPreferences();

  const { screen } = await renderWithQuery(
    <>
      <Markdown streaming>{'foo\n\nbar'}</Markdown>
      <Markdown streaming={false}>baz</Markdown>
    </>
  );

  const carets = () =>
    [...screen.container.querySelectorAll('p')].map((paragraph) => {
      const caret = getComputedStyle(paragraph, '::after');

      return [paragraph.textContent, caret.content, caret.animationName];
    });

  await expect.poll(carets).toEqual([
    ['foo', 'none', 'none'],
    ['bar', '""', 'caret-pulse, caret-pulse'],
    ['baz', 'none', 'none'],
  ]);

  await screen.rerender(
    <>
      <Markdown streaming={false}>{'foo\n\nbar'}</Markdown>
      <Markdown streaming={false}>baz</Markdown>
    </>
  );

  await expect.poll(carets).toEqual([
    ['foo', 'none', 'none'],
    ['bar', '""', 'caret-out'],
    ['baz', 'none', 'none'],
  ]);
});

test('finished messages are not patched as if they were cut off', async () => {
  stubPreferences();

  const { screen } = await renderWithQuery(
    <Markdown streaming={false}>{'**foo** *bar'}</Markdown>
  );

  await expect.element(screen.getByText('foo')).toBeVisible();

  expect(screen.container.textContent).toBe('foo *bar');
});

test('single line breaks are kept', async () => {
  stubPreferences();

  const { screen } = await renderWithQuery(
    <Markdown streaming={false}>{'foo\nbar'}</Markdown>
  );

  await expect
    .poll(() => screen.container.querySelector('p')?.innerHTML)
    .toBe('foo<br>\nbar');
});

test('each paragraph starts on the side its language does', async () => {
  stubPreferences();

  const { screen } = await renderWithQuery(
    <Markdown streaming={false}>{'foo\n\nمرحبا foo'}</Markdown>
  );

  const sides = () =>
    [...screen.container.querySelectorAll('p')].map((paragraph) => {
      const text = document.createRange();

      text.selectNodeContents(paragraph);

      return text.getBoundingClientRect().left ===
        paragraph.getBoundingClientRect().left
        ? 'left'
        : 'right';
    });

  await expect.poll(sides).toEqual(['left', 'right']);
});

test('each list item puts its bullet on the side its language starts', async () => {
  stubPreferences();

  const { screen } = await renderWithQuery(
    <Markdown streaming={false}>{'- foo\n- مرحبا'}</Markdown>
  );

  await expect
    .poll(() =>
      [...screen.container.querySelectorAll('li')].map(
        (item) => getComputedStyle(item).direction
      )
    )
    .toEqual(['ltr', 'rtl']);
});

test('streamed words fade in', async () => {
  stubPreferences();

  const { screen } = await renderWithQuery(
    <Markdown streaming>{'foo bar'}</Markdown>
  );

  await expect
    .poll(() =>
      [...screen.container.querySelectorAll('[data-sd-animate]')].map(
        (word) => getComputedStyle(word).animationName
      )
    )
    .toEqual(['sd-fadeIn', 'sd-fadeIn']);
});

test('no word waits long to fade in', async () => {
  stubPreferences();

  const { screen } = await renderWithQuery(
    <Markdown streaming>{'foo '.repeat(500)}</Markdown>
  );

  await expect
    .poll(() =>
      [...screen.container.querySelectorAll('[data-sd-animate]')]
        .map((word) => getComputedStyle(word).animationDelay)
        .at(-1)
    )
    .toBe('0.4s');
});

test('only new words animate as a reply grows', async () => {
  stubPreferences();

  const { screen } = await renderWithQuery(<Markdown streaming>foo</Markdown>);

  const foo = screen.getByText('foo');

  await expect.element(foo).toBeVisible();

  await Promise.all(
    foo
      .element()
      .getAnimations()
      .map(({ finished }) => finished)
  );

  await screen.rerender(<Markdown streaming>foo bar</Markdown>);

  await expect
    .poll(() =>
      [...screen.container.querySelectorAll('[data-sd-animate]')].map(
        (word) => [word.textContent, getComputedStyle(word).animationName]
      )
    )
    .toEqual([
      ['foo ', 'none'],
      ['bar', 'sd-fadeIn'],
    ]);
});

test('code blocks and tables can be scrolled from the keyboard', async () => {
  stubPreferences();

  const { screen } = await renderWithQuery(
    <Markdown streaming={false}>
      {'```ts\nfoo\n```\n\n| bar |\n| --- |\n| baz |'}
    </Markdown>
  );

  await expect
    .poll(() =>
      [...screen.container.querySelectorAll('[tabindex]')].map((element) => [
        element.getAttribute('role'),
        element.getAttribute('aria-label'),
        element.getAttribute('tabindex'),
      ])
    )
    .toEqual([
      ['group', 'Code', '0'],
      ['group', 'Table', '0'],
    ]);
});

test('a long table shows every row without scrolling by itself', async () => {
  stubPreferences();

  const { screen } = await renderWithQuery(
    <Markdown streaming={false}>
      {'| foo |\n| --- |\n' + '| bar |\n'.repeat(20)}
    </Markdown>
  );

  await expect
    .poll(() => {
      const { clientHeight, scrollHeight } =
        screen.container.querySelector('[aria-label=Table]') ?? {};

      return clientHeight && scrollHeight === clientHeight;
    })
    .toBe(true);
});

test('table buttons show above the table on a touch screen', async () => {
  await emulateTouch();
  stubPreferences();

  const { screen } = await renderWithQuery(
    <Markdown streaming={false}>{'| foo |\n| --- |\n| bar |'}</Markdown>
  );

  await expect
    .poll(() => {
      const controls = screen.container.querySelector(
        '[data-streamdown=table-wrapper] > div:first-child'
      );

      const heading = screen.container.querySelector('th');

      return (
        controls &&
        heading && {
          above:
            controls.getBoundingClientRect().bottom <=
            heading.getBoundingClientRect().top,
          opacity: getComputedStyle(controls).opacity,
        }
      );
    })
    .toEqual({ above: true, opacity: '1' });
});

async function taskStyles(words: boolean) {
  stubPreferences({ words });

  const { screen } = await renderWithQuery(
    <Markdown streaming={false}>{'- [x] foo'}</Markdown>
  );

  const box = screen.getByRole('checkbox');

  await expect.element(box).toBeInTheDocument();

  const { appearance, backgroundColor } = getComputedStyle(box.element());

  const bullet = getComputedStyle(
    screen.getByRole('listitem').element()
  ).listStyleType;

  await screen.unmount();

  return { appearance, backgroundColor, bullet };
}

test('code and table buttons have room for a finger on a touch screen', async () => {
  await emulateTouch();
  stubPreferences();

  const { screen } = await renderWithQuery(
    <Markdown streaming={false}>
      {'```js\nfoo\n```\n\n| bar |\n| --- |\n| baz |'}
    </Markdown>
  );

  await expect
    .poll(() =>
      [...screen.container.querySelectorAll('button')].map((button) => {
        const { height, width } = getComputedStyle(button, '::after');

        return [parseFloat(height), parseFloat(width)].map(Math.round);
      })
    )
    .toEqual(Array.from({ length: 5 }, () => [44, 44]));

  const centers = [...screen.container.querySelectorAll('button')].map(
    (button) => {
      const { left, width } = button.getBoundingClientRect();

      return left + width / 2;
    }
  );

  const [download = 0, copyCode = 0, copyTable = 0, save = 0, full = 0] =
    centers;

  expect([copyCode - download, save - copyTable, full - save]).toEqual([
    44, 44, 44,
  ]);
});

test('a task list shows Lab’s checkboxes in place of bullets', async () => {
  const shown = {
    appearance: 'none',
    backgroundColor: 'oklch(0.205 0 0)',
    bullet: 'none',
  };

  expect([await taskStyles(false), await taskStyles(true)]).toEqual([
    shown,
    shown,
  ]);
});

test('formulas are drawn', async () => {
  stubPreferences();

  const { screen } = await renderWithQuery(
    <Markdown streaming={false}>{'foo $x$\n\n$$\\frac{1}{2}$$'}</Markdown>
  );

  await expect
    .poll(() =>
      [...screen.container.querySelectorAll('annotation')].map((formula) => [
        formula.textContent,
        formula.closest('.katex-display') !== null,
      ])
    )
    .toEqual([
      ['x', false],
      ['\\frac{1}{2}', true],
    ]);
});
