import '@/index.css';
import { swipe } from '@/test/helpers';
import { useState } from 'react';
import { expect, onTestFinished, test } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { Sheet, SheetContent, SheetTitle } from './sheet';

function BottomSheet() {
  const [open, setOpen] = useState(true);

  return (
    <Sheet onOpenChange={setOpen} open={open}>
      <SheetContent aria-describedby={undefined} side='bottom'>
        <SheetTitle>foo</SheetTitle>
        <div className='h-50' />
      </SheetContent>
    </Sheet>
  );
}

test('a bottom sheet follows a swipe down and closes once it goes far enough', async () => {
  const screen = await render(<BottomSheet />);

  const sheet = screen.getByRole('dialog').element() as HTMLElement;
  const title = screen.getByText('foo').element();
  const height = sheet.offsetHeight;

  const short = swipe(title, [
    [0, 0, 0],
    [0, height / 4 + 6, 1000],
  ]);

  expect(sheet.style.transform).toBe('translateY(25%)');

  short.finish(2000);

  expect(sheet.style.transform).toBe('');
  await expect.element(screen.getByRole('dialog')).toBeVisible();

  swipe(title, [
    [0, 0, 0],
    [0, height, 1000],
  ]).finish(2000);

  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
});

function view(open: boolean) {
  return (
    <Sheet onOpenChange={() => undefined} open={open}>
      <SheetContent aria-describedby={undefined} side='bottom'>
        <SheetTitle>foo</SheetTitle>
      </SheetContent>
    </Sheet>
  );
}

test('a sheet opened again while a swipe closes it comes back into view', async () => {
  const screen = await render(view(true));

  const sheet = screen.getByRole('dialog').element() as HTMLElement;

  await Promise.all(sheet.getAnimations().map(({ finished }) => finished));

  const { height, top } = sheet.getBoundingClientRect();

  swipe(screen.getByText('foo').element(), [
    [0, 0, 0],
    [0, height, 1000],
  ]).finish(2000);

  await screen.rerender(view(false));
  await screen.rerender(view(true));

  expect(screen.getByRole('dialog').element()).toBe(sheet);
  await expect.poll(() => sheet.getBoundingClientRect().top).toBe(top);
});

test('a side sheet ends above the keyboard', async () => {
  const root = document.documentElement;

  onTestFinished(() => {
    delete root.dataset.keyboard;
    root.style.removeProperty('--visible-height');
  });

  const screen = await render(
    <Sheet open>
      <SheetContent aria-describedby={undefined} side='left'>
        <SheetTitle>foo</SheetTitle>
      </SheetContent>
    </Sheet>
  );

  root.dataset.keyboard = 'open';
  root.style.setProperty('--visible-height', '300px');

  const sheet = screen.getByRole('dialog').element() as HTMLElement;

  expect(sheet.offsetHeight).toBe(300);
});

function FieldSheet() {
  const [open, setOpen] = useState(true);

  return (
    <Sheet onOpenChange={setOpen} open={open}>
      <SheetContent aria-describedby={undefined} side='bottom'>
        <SheetTitle>foo</SheetTitle>
        <input aria-label='bar' data-keeps-escape />
        <input aria-label='baz' />
      </SheetContent>
    </Sheet>
  );
}

test('escape closes a sheet only when nothing in it needs the key', async () => {
  const screen = await render(<FieldSheet />);

  await screen.getByRole('textbox', { name: 'bar' }).click();
  await userEvent.keyboard('{Escape}');

  await screen.getByRole('textbox', { name: 'baz' }).click();
  await userEvent.keyboard('{Escape}');

  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
});
