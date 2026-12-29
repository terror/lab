import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './dropdown-menu';

test('a finger opens a menu when it lifts, not when it lands', async () => {
  const screen = await render(
    <DropdownMenu>
      <DropdownMenuTrigger>foo</DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem>bar</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const trigger = screen.getByText('foo').element() as HTMLElement;

  const open = () => trigger.getAttribute('aria-expanded');

  trigger.dispatchEvent(
    new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' })
  );

  await new Promise(requestAnimationFrame);

  expect(open()).toBe('false');

  trigger.click();

  await expect.poll(open).toBe('true');
});
