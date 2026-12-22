import '@/index.css';
import { type TestContext, expect, test } from 'vitest';
import { render } from 'vitest-browser-react';
import { cdp } from 'vitest/browser';

import { Button } from './button';
import { Checkbox } from './checkbox';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
} from './dropdown-menu';
import { Switch } from './switch';
import { TextButton } from './text-button';

const sizes = ['default', 'sm', 'icon', 'icon-xs', 'icon-sm'] as const;

async function touch(onTestFinished: TestContext['onTestFinished']) {
  await cdp().send('Emulation.setTouchEmulationEnabled', { enabled: true });

  onTestFinished(async () => {
    await cdp().send('Emulation.setTouchEmulationEnabled', { enabled: false });
  });
}

test('buttons, switches, and checkboxes get a 44px hit area on a touch screen', async ({
  onTestFinished,
}) => {
  await touch(onTestFinished);

  await render(
    <>
      {sizes.map((size) => (
        <Button key={size} size={size}>
          foo
        </Button>
      ))}
      <Button className='size-5'>bar</Button>
      <TextButton>bar</TextButton>
      <Switch aria-label='baz' />
      <Switch aria-label='qux' size='sm' />
      <Checkbox aria-label='quux' />
    </>
  );

  const smallest = [
    ...document.querySelectorAll(
      '[data-slot=button], [data-slot=switch], [data-slot=checkbox]'
    ),
  ].map((control) => {
    const { height, width } = getComputedStyle(control, '::after');

    return Math.round(
      Math.min(Number.parseFloat(height), Number.parseFloat(width))
    );
  });

  expect(smallest).toEqual([44, 44, 44, 44, 44, 44, 44, 44, 44, 44]);
});

test('menu items are 44px tall on a touch screen', async ({
  onTestFinished,
}) => {
  await touch(onTestFinished);

  const { baseElement } = await render(
    <DropdownMenu open>
      <DropdownMenuContent>
        <DropdownMenuItem>foo</DropdownMenuItem>
        <DropdownMenuCheckboxItem>bar</DropdownMenuCheckboxItem>
        <DropdownMenuRadioGroup>
          <DropdownMenuRadioItem value='baz'>baz</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>qux</DropdownMenuSubTrigger>
        </DropdownMenuSub>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  expect(
    [...baseElement.querySelectorAll<HTMLElement>('[role^=menuitem]')].map(
      ({ offsetHeight }) => offsetHeight
    )
  ).toEqual([44, 44, 44, 44]);
});
