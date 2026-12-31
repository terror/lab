import { emulateTouch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';

import { Command, CommandDialog, CommandItem, CommandList } from './command';

test('a command dialog names itself only while it is open', async () => {
  const screen = await render(
    <CommandDialog description='bar' open={false} title='foo' />
  );

  const closed = screen.container.textContent;

  await screen.rerender(<CommandDialog description='bar' open title='foo' />);

  await expect
    .element(screen.getByRole('dialog', { name: 'foo' }))
    .toHaveAccessibleDescription('bar');

  expect(closed).toBe('');
});

test('a finger that scrolls the list doesn’t move the highlight', async () => {
  await emulateTouch();

  const onSelect = vi.fn<(value: string) => void>();

  const screen = await render(
    <Command>
      <CommandList>
        <CommandItem>foo</CommandItem>
        <CommandItem onSelect={onSelect}>bar</CommandItem>
      </CommandList>
    </Command>
  );

  const foo = screen.getByRole('option', { name: 'foo' });
  const bar = screen.getByRole('option', { name: 'bar' });

  await expect.element(foo).toHaveAttribute('aria-selected', 'true');

  await bar.hover();

  await expect.element(foo).toHaveAttribute('aria-selected', 'true');

  await bar.click();

  expect(onSelect).toHaveBeenCalledExactlyOnceWith('bar');
});
