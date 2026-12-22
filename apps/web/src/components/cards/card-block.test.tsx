import { Choose } from '@/lib/chat/choose';
import { cardExample, cardSignatures } from '@lab/server/schemas';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';

import { CardBlock } from './card-block';
import { library } from './library';

function block(code: string, isIncomplete = false) {
  return <CardBlock code={code} isIncomplete={isIncomplete} language='card' />;
}

async function shown(code: string) {
  const { container } = await render(block(code));

  return container.textContent;
}

test('the prompt describes the components that exist', () => {
  const described = cardSignatures.map((line) => line.split(' — ')[0]);

  const existing = library
    .prompt()
    .split('\n')
    .flatMap((line) =>
      /^[A-Z]\w*\(.*\) — /.test(line) ? line.split(' — ')[0] : []
    );

  expect(new Set(described)).toEqual(new Set(existing));
});

test('the example in the prompt renders as a card whose choices send a message', async () => {
  const choose = vi.fn();

  const screen = await render(
    <Choose value={choose}>{block(cardExample)}</Choose>
  );

  await expect
    .element(screen.getByRole('meter', { name: 'Groceries' }))
    .toHaveAttribute('aria-valuetext', '$604');

  await screen.getByRole('button', { name: 'Compare with last year' }).click();

  expect(choose.mock.calls).toEqual([['Compare with last year']]);
});

test('a card that can’t be shown in full becomes text', async () => {
  expect([
    await shown('root = Card([foo])\nfoo = Pie("bar", "it’s \\"baz\\"")'),
    await shown('root = Card([foo, bar])\nfoo = Stats([Stat("baz", "1")])'),
    await shown(
      'root = Card([foo, foo, foo])\nfoo = Stats([Stat("bar", "1")])'
    ),
    await shown(`root = ${'Card(['.repeat(1000)}"foo"${'])'.repeat(1000)}`),
    await shown('foo'),
  ]).toEqual(['bar · it’s "baz"', 'baz · 1', 'bar · 1', 'foo', 'foo']);
});

test('a card fills in while it is written', async () => {
  const screen = await render(
    block(
      'root = Card([foo, bar])\nfoo = Stats([Stat("baz", "1")])\nbar = Ba',
      true
    )
  );

  expect(screen.container.textContent).toBe('baz1');
});
