import { renderWithQuery, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';
import '@/index.css';

import { DiagramBlock } from './diagram-block';

function open(code: string, isIncomplete = false) {
  stubFetch(() =>
    Response.json({
      preferences: { chatSort: 'activity', lineNumbers: false, theme: 'dark' },
    })
  );

  return renderWithQuery(
    <DiagramBlock code={code} isIncomplete={isIncomplete} language='mermaid' />
  );
}

test('a diagram can be copied, downloaded and opened in full screen', async () => {
  const code = 'flowchart LR\n  foo --> bar';

  const writeText = vi
    .spyOn(navigator.clipboard, 'writeText')
    .mockResolvedValue();

  const files: string[] = [];

  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement
  ) {
    files.push(this.download);
  });

  const { screen } = await open(code);

  await screen.getByRole('button', { name: 'Copy' }).click();

  for (const name of ['PNG image', 'SVG image']) {
    await screen.getByRole('button', { name: 'Download' }).click();
    await screen.getByRole('menuitem', { name }).click();
  }

  await expect
    .poll(() => files.toSorted())
    .toEqual(['diagram.png', 'diagram.svg']);

  await screen.getByRole('button', { name: 'Full screen' }).click();

  await expect
    .poll(() =>
      [
        ...screen
          .getByRole('dialog', { name: 'Diagram' })
          .element()
          .querySelectorAll('.nodeLabel'),
      ].map((node) => node.textContent)
    )
    .toEqual(['foo', 'bar']);

  expect(writeText.mock.calls).toEqual([[code]]);
});

test('a diagram uses the font and size chosen for Lab', async () => {
  const { screen } = await open('flowchart LR\n  bar');

  await expect.element(screen.getByText('bar')).toBeVisible();

  const { style } = document.documentElement;

  style.fontFamily = 'foo';
  style.fontSize = '20px';

  await expect
    .poll(() => {
      const label = screen.container.querySelector('.nodeLabel');

      if (!label) {
        return undefined;
      }

      const { fontFamily, fontSize } = getComputedStyle(label);

      return [fontFamily, fontSize];
    })
    .toEqual(['foo', '17.5px']);

  document.documentElement.removeAttribute('style');
});

test('a diagram that is unfinished or broken says so', async () => {
  const unfinished = await open('foo', true);

  await expect
    .element(unfinished.screen.getByText('Drawing a diagram'))
    .toBeVisible();

  await unfinished.screen.unmount();

  const broken = await open('foo');

  await expect
    .poll(() => broken.screen.container.textContent)
    .toBe('Couldn’t draw this diagram.foo');
});
