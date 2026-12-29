import '@/index.css';
import { emulateTouch, swipe } from '@/test/helpers';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './dropdown-menu';

test('a menu on a phone is a sheet that a swipe down closes', async () => {
  await emulateTouch();
  await page.viewport(390, 700);

  const screen = await render(
    <DropdownMenu defaultOpen>
      <DropdownMenuTrigger>foo</DropdownMenuTrigger>
      <DropdownMenuContent className='w-72'>
        <DropdownMenuItem>bar</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const menu = screen.getByRole('menu').element() as HTMLElement;
  const item = screen.getByText('bar').element() as HTMLElement;

  await Promise.all(menu.getAnimations().map(({ finished }) => finished));

  const { bottom, left, width } = menu.getBoundingClientRect();

  expect([bottom, left, width, item.offsetHeight]).toEqual([700, 0, 390, 44]);

  swipe(item, [
    [0, 0, 0],
    [0, menu.offsetHeight, 1000],
  ]).finish(2000);

  await expect.element(screen.getByRole('menu')).not.toBeInTheDocument();
});

test('the page behind a menu on a phone is dimmed and out of reach', async () => {
  await emulateTouch();
  await page.viewport(390, 700);

  vi.stubGlobal('devicePixelRatio', 3);

  const screen = await render(
    <DropdownMenu defaultOpen>
      <DropdownMenuTrigger>foo</DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem>bar</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  await expect
    .poll(() => document.elementFromPoint(195, 20))
    .toBe(screen.getByRole('menu').element().parentElement);
});
