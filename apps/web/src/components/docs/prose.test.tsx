import { loadWords } from '@/components/markdown/load-words';
import { renderWithRouter } from '@/test/helpers';
import { beforeAll, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

import { Markdown, Prose } from './prose';

beforeAll(async () => {
  await loadWords();
});

test('headings can be linked to and links to other pages open without a reload', async () => {
  const { router, screen } = await renderWithRouter(
    () => (
      <Prose>
        <Markdown>
          {
            '## 1. Foo `bar`\n\n### Baz & bob\n\n[foo](/docs/foo#bar) [bar](https://bar.com)'
          }
        </Markdown>
      </Prose>
    ),
    { path: '/docs/baz', route: '/docs/$' }
  );

  await expect
    .poll(() =>
      [...screen.container.querySelectorAll('h2, h3')].map((heading) => [
        heading.id,
        heading.textContent,
      ])
    )
    .toEqual([
      ['foo-bar', '1Foo bar'],
      ['baz-bob', 'Baz & bob'],
    ]);

  await expect
    .element(screen.getByRole('link', { name: 'bar' }))
    .toHaveAttribute('target', '_blank');

  const link = screen.getByRole('link', { name: 'foo' });

  const handled: boolean[] = [];

  screen.container.addEventListener('click', (event) => {
    handled.push(event.defaultPrevented);
    event.preventDefault();
  });

  await link.click({ modifiers: ['ControlOrMeta'] });

  link.element().focus();

  await userEvent.keyboard('{Enter}');

  await expect.poll(() => router.state.location.href).toBe('/docs/foo#bar');

  expect(handled).toEqual([false, true]);
});
