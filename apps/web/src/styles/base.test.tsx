import '@/index.css';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { watchModality } from '@/lib/modality';
import { emulateTouch } from '@/test/helpers';
import { expect, onTestFinished, test } from 'vitest';
import { render } from 'vitest-browser-react';
import { cdp, userEvent } from 'vitest/browser';

test('fields are large enough on touch screens that phones don’t zoom in', async () => {
  document.documentElement.style.fontSize = '75%';

  onTestFinished(() => {
    document.documentElement.style.fontSize = '';
  });

  const screen = await render(<Input className='text-sm' />);

  const field = screen.getByRole('textbox').element();

  expect(getComputedStyle(field).fontSize).toBe('10.5px');

  await emulateTouch();

  await expect.poll(() => getComputedStyle(field).fontSize).toBe('16px');
});

function outline() {
  return getComputedStyle(document.activeElement ?? document.body);
}

test('Tab draws the focus ring and a click never does', async () => {
  const stop = watchModality();

  const screen = await render(
    <>
      <Button>foo</Button>
      <Input aria-label='bar' />
    </>
  );

  const seen = new Array<string>();

  await screen.getByRole('textbox').click();

  seen.push(outline().outlineStyle);

  await userEvent.tab({ shift: true });

  seen.push(outline().outlineStyle);

  const { outlineColor, outlineOffset, outlineWidth } = outline();

  await userEvent.tab();

  seen.push(outline().outlineStyle);

  await screen.getByRole('textbox').click();

  seen.push(outline().outlineStyle);

  stop();

  expect({
    ring: { color: outlineColor, offset: outlineOffset, width: outlineWidth },
    seen,
  }).toEqual({
    ring: { color: 'oklch(0.145 0 0)', offset: '2px', width: '2px' },
    seen: ['none', 'solid', 'solid', 'none'],
  });
});

test('a shell with focus-ring-within draws the ring for its field', async () => {
  const stop = watchModality();

  const screen = await render(
    <>
      <Button>foo</Button>
      <div className='focus-ring-within'>
        <textarea aria-label='bar' />
      </div>
    </>
  );

  const field = screen.getByRole('textbox');

  const seen = new Array<string[]>();

  const look = () => {
    const element = field.element();

    seen.push(
      [element, element.parentElement ?? element].map(
        (node) => getComputedStyle(node).outlineStyle
      )
    );
  };

  await field.click();

  look();

  await userEvent.tab({ shift: true });
  await userEvent.tab();

  look();

  stop();

  expect(seen).toEqual([
    ['none', 'none'],
    ['none', 'solid'],
  ]);
});

const sizes = ['default', 'sm', 'icon', 'icon-xs', 'icon-sm'] as const;

test('buttons, switches, and checkboxes get a 44px hit area on a touch screen', async () => {
  await emulateTouch();

  await render(
    <>
      {sizes.map((size) => (
        <Button key={size} size={size}>
          foo
        </Button>
      ))}
      <Button className='size-5'>bar</Button>
      <Switch aria-label='baz' />
      <Checkbox aria-label='qux' />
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

  expect(smallest).toEqual([44, 44, 44, 44, 44, 44, 44, 44]);
});

async function inset(bottom: number) {
  await cdp().send('Emulation.setSafeAreaInsetsOverride', {
    insets: { bottom },
  });
}

test('padding grows to clear the home indicator and shrinks above the keyboard', async () => {
  const { dataset } = document.documentElement;

  onTestFinished(() => {
    delete dataset.keyboard;

    return inset(0);
  });

  const screen = await render(<p className='pb-safe-6'>foo</p>);

  const padding = () =>
    getComputedStyle(screen.getByText('foo').element()).paddingBottom;

  expect(padding()).toBe('24px');

  await inset(34);

  await expect.poll(padding).toBe('34px');

  dataset.keyboard = 'open';

  expect(padding()).toBe('8px');
});

test('holding the interface by touch doesn’t select it, but messages can be selected', async () => {
  await emulateTouch();

  const screen = await render(
    <>
      <header>foo</header>
      <p>bar</p>
    </>
  );

  const selectable = ['foo', 'bar'].map(
    (text) => getComputedStyle(screen.getByText(text).element()).userSelect
  );

  expect(selectable).toEqual(['none', 'auto']);
});

test('padding in a bottom sheet leaves out what the sheet already adds', async () => {
  onTestFinished(() => inset(0));

  const screen = await render(
    <div data-side='bottom' data-slot='sheet-content'>
      <p className='pb-safe-4'>foo</p>
    </div>
  );

  const padding = () =>
    getComputedStyle(screen.getByText('foo').element()).paddingBottom;

  expect(padding()).toBe('16px');

  await inset(34);

  await expect.poll(padding).toBe('0px');
});

test('the page behind a menu keeps its styles but can’t be pressed', async () => {
  const screen = await render(<Button className='fixed inset-0'>foo</Button>, {
    container: document.body.appendChild(
      Object.assign(document.createElement('div'), { id: 'root' })
    ),
  });

  const button = screen.getByRole('button').element();

  const page = () => ({
    pointerEvents: getComputedStyle(button).pointerEvents,
    pressed: document.elementFromPoint(9, 9),
  });

  const open = page();

  document.body.style.pointerEvents = 'none';

  onTestFinished(() => {
    document.body.style.pointerEvents = '';
  });

  expect({ behind: page(), open }).toEqual({
    behind: { pointerEvents: 'auto', pressed: screen.container },
    open: { pointerEvents: 'auto', pressed: button },
  });
});

function blurs() {
  return [...document.querySelectorAll('[data-slot$=-overlay]')].map(
    (overlay) => getComputedStyle(overlay).backdropFilter
  );
}

test('the page behind a dialog or sheet is blurred, but only dimmed on a touch screen', async () => {
  await render(
    <>
      <Dialog open>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>foo</DialogTitle>
        </DialogContent>
      </Dialog>
      <AlertDialog open>
        <AlertDialogContent aria-describedby={undefined}>
          <AlertDialogTitle>bar</AlertDialogTitle>
        </AlertDialogContent>
      </AlertDialog>
      <Sheet open>
        <SheetContent aria-describedby={undefined}>
          <SheetTitle>baz</SheetTitle>
        </SheetContent>
      </Sheet>
    </>
  );

  expect(blurs()).toEqual(['blur(4px)', 'blur(4px)', 'blur(4px)']);

  await emulateTouch();

  await expect.poll(blurs).toEqual(['none', 'none', 'none']);
});
