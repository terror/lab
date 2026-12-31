import { useEffect, useRef, useState } from 'react';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { Button } from './button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from './sheet';

function Page() {
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => input.current?.focus(), []);

  return <input ref={input} />;
}

function Navigation() {
  const [open, setOpen] = useState(false);
  const [moved, setMoved] = useState(false);

  return (
    <>
      <Button onClick={() => setOpen(true)}>foo</Button>
      <Sheet onOpenChange={setOpen} open={open}>
        <SheetContent>
          <SheetTitle>bar</SheetTitle>
          <SheetDescription>baz</SheetDescription>
          <Button
            onClick={() => {
              setOpen(false);
              setMoved(true);
            }}
          >
            qux
          </Button>
        </SheetContent>
      </Sheet>
      {moved && <Page />}
    </>
  );
}

test('a sheet gives focus back when it closes, unless the page it opened took it', async () => {
  const screen = await render(<Navigation />);

  const opener = screen.getByRole('button', { name: 'foo' });

  await opener.click();

  await expect.element(screen.getByRole('dialog')).toBeVisible();

  await userEvent.keyboard('{Escape}');

  await expect.element(opener).toHaveFocus();

  await opener.click();
  await screen.getByRole('button', { name: 'qux' }).click();

  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();

  await new Promise((resolve) => {
    setTimeout(resolve);
  });

  expect(document.activeElement).toBe(screen.getByRole('textbox').element());
});
