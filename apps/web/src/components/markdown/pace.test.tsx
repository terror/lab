import { renderWithQuery, stubPreferences } from '@/test/helpers';
import { expect, test } from 'vitest';

import { Markdown } from './markdown';
import { PAUSE_MS, endsInLongBlock } from './pace';

const row = '| foo bar | baz |\n';
const table = `| a | b |\n| --- | --- |\n${row.repeat(150)}`;
const code = `\`\`\`ts\n${'const foo = 1;\n'.repeat(150)}`;

test.each([
  ['a long table', table, true],
  ['long code', code, true],
  ['long code with blank lines', code.replaceAll(';\n', ';\n\n'), true],
  ['long code in a list', `- foo\n\n  ${code}`, true],
  ['a short table after long text', `${'foo '.repeat(600)}\n\n${row}`, false],
  ['long text', 'foo '.repeat(600), false],
  ['text after a long table', `${table}\nfoo`, false],
  ['text after long code', `${code}\`\`\`\nfoo`, false],
])('%s is long: %#', (_name, markdown, long) => {
  expect(endsInLongBlock(markdown)).toBe(long);
});

function block(container: Element) {
  return container.querySelector(
    '[data-streamdown=table], [data-streamdown=code-block-body]'
  )?.textContent;
}

async function show(markdown: string) {
  stubPreferences();

  const { screen } = await renderWithQuery(
    <Markdown streaming={false}>{markdown}</Markdown>
  );

  const written = () => block(screen.container);

  await expect.poll(written).toContain('end');

  const text = written();

  await screen.unmount();

  return text;
}

test.each([
  ['table', table, '| end | baz |\n'],
  ['code', code, 'end\n'],
])(
  'a long %s waits between updates and ends up complete',
  async (_name, start, added) => {
    const whole = await show(start + added + added);

    stubPreferences();

    const { screen } = await renderWithQuery(
      <Markdown streaming>{start}</Markdown>
    );

    const written = () => block(screen.container);

    await expect.poll(written).toContain('foo');

    const began = performance.now();

    await screen.rerender(<Markdown streaming>{start + added}</Markdown>);

    expect(written()).not.toContain('end');

    await expect.poll(written).toContain('end');

    expect(performance.now() - began).toBeGreaterThanOrEqual(PAUSE_MS);

    await screen.rerender(
      <Markdown streaming>{`${start}${added}${added}`}</Markdown>
    );

    await screen.rerender(
      <Markdown streaming={false}>{start + added + added}</Markdown>
    );

    await expect.poll(written).toBe(whole);
  }
);

test('text after a long table shows at once', async () => {
  stubPreferences();

  const { screen } = await renderWithQuery(
    <Markdown streaming>{`${table}\nqux`}</Markdown>
  );

  await expect.element(screen.getByText('qux')).toBeVisible();

  await screen.rerender(<Markdown streaming>{`${table}\nqux end`}</Markdown>);

  expect(screen.container.textContent).toContain('end');
});
