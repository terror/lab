import { Button } from '@/components/ui/button';
import { renderWithQuery, stubPreferences } from '@/test/helpers';
import { startTransition, useState } from 'react';
import { expect, test } from 'vitest';

import { loadMarkdown } from './load-markdown';
import { Markdown } from './markdown';

const replies = Array.from({ length: 60 }, (_, index) => `foo ${index}`);

function Replies() {
  const [shown, setShown] = useState(false);

  return (
    <>
      <Button onClick={() => startTransition(() => setShown(true))}>bar</Button>
      {shown &&
        replies.map((reply) => (
          <Markdown key={reply} streaming={false}>
            {reply}
          </Markdown>
        ))}
    </>
  );
}

test('replies that mount while markdown finishes loading render without a React error', async () => {
  stubPreferences();

  await Promise.all([
    import('streamdown'),
    import('@streamdown/code'),
    import('remark-breaks'),
  ]);

  const errors = new Array<string>();

  const onError = (event: ErrorEvent) => {
    errors.push(event.message);
  };

  window.addEventListener('error', onError);

  const { screen } = await renderWithQuery(<Replies />);

  await screen.getByRole('button', { name: 'bar' }).click();

  await expect.element(screen.getByText('foo 59')).toBeVisible();

  window.removeEventListener('error', onError);

  expect(errors).toEqual([]);
});

test('markdown that has already loaded renders without its fallback', async () => {
  stubPreferences();

  await loadMarkdown();

  const fallbacks = new Array<Element>();

  const observer = new MutationObserver(() => {
    fallbacks.push(...document.querySelectorAll('.whitespace-pre-wrap'));
  });

  observer.observe(document.body, { childList: true, subtree: true });

  const { screen } = await renderWithQuery(
    <Markdown streaming={false}>foo</Markdown>
  );

  await expect.element(screen.getByText('foo')).toBeVisible();

  observer.disconnect();

  expect(fallbacks).toEqual([]);
});
