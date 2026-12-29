import { ToolHistory } from '@/lib/chat/tool-history';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';
import '@/index.css';

import { Markdown } from './markdown';

test('a cited page shows as a tag with its title and passage on hover', async () => {
  stubFetch(() =>
    Response.json({ preferences: { flags: {}, lineNumbers: false } })
  );

  const { screen } = await renderWithQuery(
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
  );

  const tag = screen.getByRole('link', { name: 'foo.com' });

  await expect.element(tag).toHaveAttribute('data-slot', 'citation');

  await tag.hover();

  await expect.element(screen.getByRole('tooltip')).toHaveTextContent('Foobar');

  await expect
    .element(screen.getByRole('link', { name: 'qux' }))
    .toHaveAttribute('data-streamdown', 'link');
});
