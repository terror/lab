import '@/index.css';
import { notifyError } from '@/lib/feel/notify';
import { renderWithQuery } from '@/test/helpers';
import { useState } from 'react';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { Button } from './button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from './dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './dropdown-menu';
import { Toaster } from './sonner';

function Opener() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button onClick={() => setOpen(true)}>foo</Button>
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent>
          <DialogTitle>bar</DialogTitle>
          <DialogDescription>baz</DialogDescription>
        </DialogContent>
      </Dialog>
    </>
  );
}

test('a dialog opened without a trigger gives focus back when it closes', async () => {
  const screen = await render(<Opener />);

  await screen.getByRole('button', { name: 'foo' }).click();

  await expect.element(screen.getByRole('dialog')).toBeVisible();

  await userEvent.keyboard('{Escape}');

  await expect
    .element(screen.getByRole('button', { name: 'foo' }))
    .toHaveFocus();
});

test('a toast can be dismissed without closing the dialog under it', async () => {
  const { screen } = await renderWithQuery(
    <>
      <Opener />
      <Toaster />
    </>
  );

  await screen.getByRole('button', { name: 'foo' }).click();

  notifyError('qux');
  notifyError('qux');

  await screen.getByRole('button', { name: 'Dismiss' }).click();

  await expect.element(screen.getByText('qux')).not.toBeInTheDocument();
  await expect.element(screen.getByRole('dialog')).toBeVisible();
});

function MenuOpener() {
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
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent>
          <DialogTitle>baz</DialogTitle>
          <DialogDescription>qux</DialogDescription>
        </DialogContent>
      </Dialog>
    </>
  );
}

test('a dialog opened from a menu gives focus back to the menu’s button', async () => {
  const screen = await render(<MenuOpener />);

  await screen.getByRole('button', { name: 'foo' }).click();
  await screen.getByRole('menuitem', { name: 'bar' }).click();

  await expect.element(screen.getByRole('dialog')).toBeVisible();
  await expect.element(screen.getByRole('menu')).not.toBeInTheDocument();

  await userEvent.keyboard('{Escape}');

  await expect
    .element(screen.getByRole('button', { name: 'foo' }))
    .toHaveFocus();
});

test('a title cut to one line keeps the tails of its letters', async () => {
  const screen = await render(
    <Dialog open>
      <DialogContent aria-describedby={undefined}>
        <DialogTitle className='truncate'>gjpqy</DialogTitle>
      </DialogContent>
    </Dialog>
  );

  const title = screen.getByRole('heading').element();

  expect(title.scrollHeight).toBe(title.clientHeight);
});
