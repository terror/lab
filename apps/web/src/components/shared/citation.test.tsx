import { ToolHistory } from '@/components/tools';
import { TooltipProvider } from '@/components/ui/tooltip';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';
import '@/index.css';

import { Markdown } from './markdown';

test('a cited page shows as a tag with its title and passage on hover', async () => {
  stubFetch(() => Response.json({ preferences: { lineNumbers: false } }));

  const { screen } = await renderWithQuery(
    <TooltipProvider>
      <ToolHistory
        value={[
          {
            args: {},
            details: {
              results: [
                { snippet: 'bar', title: 'Foo', url: 'https://foo.com/a' },
              ],
            },
            name: 'web_search',
          },
        ]}
      >
        <Markdown streaming={false}>
          {'Baz [foo.com](https://foo.com/a) [qux](https://foo.com/a)'}
        </Markdown>
      </ToolHistory>
    </TooltipProvider>
  );

  const tag = screen.getByRole('link', { name: 'foo.com' });

  await expect.element(tag).toHaveAttribute('data-slot', 'citation');

  await tag.hover();

  await expect.element(screen.getByRole('tooltip')).toHaveTextContent('Foobar');

  await expect
    .element(screen.getByRole('link', { name: 'qux' }))
    .toHaveAttribute('data-streamdown', 'link');
});
