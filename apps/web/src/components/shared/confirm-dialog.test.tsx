import '@/index.css';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useState } from 'react';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { ConfirmDialog } from './confirm-dialog';

test('a confirm dialog wraps a long title', async () => {
  const screen = await render(
    <ConfirmDialog
      action='bar'
      description='baz'
      onConfirm={() => undefined}
      onOpenChange={() => undefined}
      open
      title={'foo'.repeat(40)}
    />
  );

  const dialog = screen.getByRole('alertdialog').element();

  expect([dialog.scrollWidth, dialog.clientWidth]).toEqual([320, 320]);
});

function MenuConfirm() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger>foo</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={() => setOpen(true)}>
            bar
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        action='baz'
        description='qux'
        onConfirm={() => undefined}
        onOpenChange={setOpen}
        open={open}
        title='quux'
      >
        <Button>corge</Button>
      </ConfirmDialog>
    </>
  );
}

test('a confirmation starts on Cancel and gives focus back to the menu’s button', async () => {
  const screen = await render(<MenuConfirm />);

  await screen.getByRole('button', { name: 'foo' }).click();
  await screen.getByRole('menuitem', { name: 'bar' }).click();

  await expect
    .element(screen.getByRole('button', { name: 'Cancel' }))
    .toHaveFocus();
  await expect.element(screen.getByRole('menu')).not.toBeInTheDocument();

  await userEvent.keyboard('{Escape}');

  await expect
    .element(screen.getByRole('button', { name: 'foo' }))
    .toHaveFocus();
});

test('a click outside leaves a confirmation open', async () => {
  const onOpenChange = vi.fn();

  await render(
    <ConfirmDialog
      action='foo'
      description='bar'
      onConfirm={() => undefined}
      onOpenChange={onOpenChange}
      open
      title='baz'
    />
  );

  await userEvent.click(document.documentElement, {
    position: { x: 1, y: 1 },
  });

  expect(onOpenChange).not.toHaveBeenCalled();
});
