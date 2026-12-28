import { Toaster } from '@/components/ui/sonner';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';
import '@/index.css';

import { MessageActions } from './message-actions';

test('copy folds into a check and retry spins once', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const writeText = vi
    .spyOn(navigator.clipboard, 'writeText')
    .mockResolvedValue();

  writeText.mockClear();

  const { screen } = await renderWithQuery(
    <MessageActions
      latest
      model={undefined}
      onRetry={() => undefined}
      spin
      text='foo'
      versions={null}
    />
  );

  await screen.getByRole('button', { name: 'Copy' }).click();
  await screen.getByRole('button', { name: 'Retry' }).click();

  await expect
    .element(screen.getByRole('button', { name: 'Copied' }))
    .toBeVisible();

  const icon = screen.container.querySelector('[data-slot=copy-icon]');
  const back = icon?.querySelector('[data-part=back]');
  const spin = screen
    .getByRole('button', { name: 'Retry' })
    .element()
    .querySelector('svg');

  expect({
    copied: icon?.getAttribute('data-state'),
    fold: back && getComputedStyle(back).transitionDuration,
    spin: spin && getComputedStyle(spin).animationName,
    text: writeText.mock.calls,
  }).toEqual({
    copied: 'copied',
    fold: '0.14s, 0.14s',
    spin: 'retry',
    text: [['foo']],
  });
});

test('says when copying fails', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(
    new Error('foo')
  );

  const { screen } = await renderWithQuery(
    <>
      <MessageActions
        latest
        model={undefined}
        onRetry={undefined}
        spin={false}
        text='bar'
        versions={null}
      />
      <Toaster />
    </>
  );

  await screen.getByRole('button', { name: 'Copy' }).click();

  await expect
    .element(screen.getByText('Couldn’t copy that. Try again.'))
    .toBeVisible();
});

test('reading aloud can be stopped and started again when the browser never says it stopped', async () => {
  vi.spyOn(window.speechSynthesis, 'cancel').mockReturnValue();

  const speak = vi.spyOn(window.speechSynthesis, 'speak').mockReturnValue();

  const { screen } = await renderWithQuery(
    <MessageActions
      latest
      model={undefined}
      onRetry={undefined}
      spin={false}
      text='foo'
      versions={null}
    />
  );

  await screen.getByRole('button', { name: 'Read aloud' }).click();
  await screen.getByRole('button', { name: 'Stop reading' }).click();
  await screen.getByRole('button', { name: 'Read aloud' }).click();

  await expect
    .element(screen.getByRole('button', { name: 'Stop reading' }))
    .toBeVisible();

  expect(speak.mock.calls.map(([{ text }]) => text)).toEqual(['foo', 'foo']);
});

test('reading aloud leaves out formatting but not the signs in the text', async () => {
  vi.spyOn(window.speechSynthesis, 'cancel').mockReturnValue();

  const speak = vi.spyOn(window.speechSynthesis, 'speak').mockReturnValue();

  const { screen } = await renderWithQuery(
    <MessageActions
      latest
      model={undefined}
      onRetry={undefined}
      spin={false}
      text={[
        '# foo',
        '> **bar *baz*** _qux_ ~~bob~~',
        '* `foo_bar` C# 5 > 3 * 2 ~10 a_b_c',
        '[foo](https://foo.com/a_(b))',
        '|foo|',
        '|---|',
        '***',
      ].join('\n')}
      versions={null}
    />
  );

  await screen.getByRole('button', { name: 'Read aloud' }).click();

  expect(speak.mock.calls.map(([{ text }]) => text)).toEqual([
    'foo\nbar baz qux bob\nfoo_bar C# 5 > 3 * 2 ~10 a_b_c\nfoo\nfoo\n\n',
  ]);
});
