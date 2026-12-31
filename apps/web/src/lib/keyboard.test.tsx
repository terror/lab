import '@/index.css';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { emulateTouch, swipe } from '@/test/helpers';
import type { ReactNode } from 'react';
import { expect, onTestFinished, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';

import { watchKeyboard } from './keyboard';

test('a dialog stays above the keyboard', async () => {
  const viewport = Object.assign(new EventTarget(), {
    height: document.documentElement.clientHeight,
    offsetTop: 0,
    scale: 1,
  });

  const resize = (height: number) => {
    viewport.height = height;
    viewport.dispatchEvent(new Event('resize'));
  };

  const full = viewport.height;

  onTestFinished(() => resize(full));

  vi.stubGlobal('visualViewport', viewport);

  watchKeyboard();

  const screen = await render(
    <Dialog open>
      <DialogContent aria-describedby={undefined}>
        <DialogTitle>foo</DialogTitle>
        <div className='h-150' />
      </DialogContent>
    </Dialog>
  );

  const edges = () => {
    const { bottom, top } = screen
      .getByRole('dialog')
      .element()
      .getBoundingClientRect();

    return [Math.round(top), Math.round(bottom)];
  };

  await expect.poll(edges).toEqual([110, 786]);

  resize(300);

  await expect.poll(edges).toEqual([16, 284]);

  resize(full);

  await expect.poll(edges).toEqual([110, 786]);
});

test('leaving on a phone puts the keyboard away', async () => {
  await emulateTouch();

  watchKeyboard();

  const screen = await render(<textarea aria-label='foo' />);

  const field = screen.getByLabelText('foo');

  await field.click();

  await expect.element(field).toHaveFocus();

  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');

  document.dispatchEvent(new Event('visibilitychange'));

  await expect.element(field).not.toHaveFocus();
});

test('dragging the page down puts the keyboard away', async () => {
  document.documentElement.dataset.keyboard = 'open';

  onTestFinished(() => {
    delete document.documentElement.dataset.keyboard;
  });

  watchKeyboard();

  const screen = await render(
    <>
      <p>foo</p>
      <textarea aria-label='bar' />
    </>
  );

  const field = screen.getByLabelText('bar');
  const page = screen.getByText('foo').element();

  const focusedAfter = (target: Element, x: number, y: number) => {
    (field.element() as HTMLElement).focus();

    swipe(target, [
      [100, 100, 0],
      [100 + x, 100 + y, 10],
    ]).finish(20);

    return document.activeElement === field.element();
  };

  expect({
    across: focusedAfter(page, 60, 50),
    down: focusedAfter(page, 0, 50),
    inField: focusedAfter(field.element(), 0, 50),
    up: focusedAfter(page, 0, -50),
  }).toEqual({ across: true, down: false, inField: true, up: true });
});

test('the keyboard is noticed when the page shrinks with it', async () => {
  await emulateTouch();

  const root = document.documentElement;
  const full = root.clientHeight;

  const viewport = Object.assign(new EventTarget(), {
    height: full,
    offsetTop: 0,
    scale: 1,
  });

  const height = vi.spyOn(root, 'clientHeight', 'get');

  const resize = (next: number) => {
    height.mockReturnValue(next);
    viewport.height = next;
    viewport.dispatchEvent(new Event('resize'));

    return root.dataset.keyboard;
  };

  vi.stubGlobal('visualViewport', viewport);

  watchKeyboard();

  expect([resize(300), resize(full)]).toEqual(['open', undefined]);
});

async function renderList(content: ReactNode) {
  await emulateTouch();

  const full = document.documentElement.clientHeight;

  const viewport = Object.assign(new EventTarget(), {
    height: full,
    offsetTop: 0,
    scale: 1,
  });

  vi.stubGlobal('visualViewport', viewport);

  watchKeyboard();

  const container = document.createElement('div');

  container.id = 'root';
  document.body.append(container);
  document.body.style.minHeight = '0';

  onTestFinished(() => {
    container.remove();
    document.body.style.removeProperty('min-height');
  });

  const screen = await render(
    <div className='fill-visible flex flex-col'>
      <div className='min-h-0 flex-1 overflow-y-auto' data-keeps-end=''>
        <div className='h-500 pt-8' data-lifts='' data-testid='foo'>
          {content}
        </div>
      </div>
      <textarea aria-label='bar' className='h-20 shrink-0' data-lifts='' />
    </div>,
    { container }
  );

  const field = screen.getByLabelText('bar').element() as HTMLElement;
  const list = screen.getByTestId('foo').element();

  return {
    bottoms: () =>
      [list, field].map((element) =>
        Math.round(element.getBoundingClientRect().bottom)
      ),
    field,
    full,
    list,
    open: () => {
      viewport.height = 300;
      viewport.dispatchEvent(new Event('resize'));
    },
  };
}

test('the end of a list and what is below it move with the keyboard', async () => {
  const { bottoms, field, full, list, open } = await renderList(null);

  list.parentElement?.scrollTo(0, 2_000);

  field.focus();

  expect(field.style.opacity).toBe('0');

  await expect.poll(() => field.style.opacity).toBe('');

  open();

  expect(bottoms()).toEqual([full - 80, full]);

  await expect.poll(bottoms).toEqual([220, 300]);

  const heights = () =>
    [document.documentElement, list].map((element) =>
      getComputedStyle(element).getPropertyValue('--visible-height')
    );

  await expect.poll(heights).toEqual(['300px', '']);

  expect(bottoms()).toEqual([220, 300]);

  field.blur();

  await expect.poll(bottoms).toEqual([full - 80, full]);
});

test('a list pinned to a message stays still when the keyboard opens', async () => {
  const { bottoms, field, list, open } = await renderList(
    <>
      <div className='h-250' />
      <p data-scroll-anchor='true'>baz</p>
    </>
  );

  const stays = async (top: number) => {
    list.parentElement?.scrollTo(0, top);

    const [before] = bottoms();

    field.focus();
    open();

    expect(list.parentElement?.getAnimations()).not.toEqual([]);

    await expect.poll(bottoms).toEqual([before, 300]);

    field.blur();

    await expect.poll(() => bottoms()[1]).not.toBe(300);
  };

  await stays(0);
  await stays(1000 - 64);
});

async function openKeyboard() {
  await emulateTouch();

  const full = document.documentElement.clientHeight;

  const viewport = Object.assign(new EventTarget(), {
    height: full,
    offsetTop: 0,
    scale: 1,
  });

  const resize = (height: number) => {
    viewport.height = height;
    viewport.dispatchEvent(new Event('resize'));
  };

  vi.stubGlobal('visualViewport', viewport);

  watchKeyboard();
  resize(300);

  onTestFinished(() => resize(full));

  return { close: () => resize(full), viewport };
}

function held(target: Element, x: number, y: number) {
  let prevented = false;

  const look = (event: Event) => {
    prevented = event.defaultPrevented;
  };

  window.addEventListener('touchmove', look, { once: true });

  swipe(target, [
    [100, 100, 0],
    [100 + x, 100 + y, 10],
  ]).finish(20);

  return prevented;
}

test('with the keyboard open, a swipe scrolls a list but never the page', async () => {
  const { close } = await openKeyboard();

  const screen = await render(
    <>
      <p>foo</p>
      <div className='h-20 overflow-y-auto' data-testid='bar'>
        <div className='h-100'>bar</div>
      </div>
      <input aria-label='baz' />
    </>
  );

  const field = screen.getByLabelText('baz');
  const list = screen.getByTestId('bar').element();
  const page = screen.getByText('foo').element();

  const open = {
    across: held(page, 50, 0),
    emptyField: held(field.element(), 0, -50),
    listDownAtTop: held(list, 0, 50),
    listUpAtTop: held(list, 0, -50),
    page: held(page, 0, -50),
  };

  list.scrollTo(0, 1_000);

  const listUpAtEnd = held(list, 0, -50);

  await field.fill('qux');

  const text = held(field.element(), 0, -50);

  close();

  expect({ ...open, closed: held(page, 0, -50), listUpAtEnd, text }).toEqual({
    across: false,
    closed: false,
    emptyField: true,
    listDownAtTop: true,
    listUpAtEnd: true,
    listUpAtTop: false,
    page: true,
    text: false,
  });
});

test('a page that a finger moved goes back once, after it stops', async () => {
  const { viewport } = await openKeyboard();

  const screen = await render(<p>foo</p>);

  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {
    viewport.offsetTop = 0;
  });

  const move = (offsetTop: number) => {
    viewport.offsetTop = offsetTop;
    viewport.dispatchEvent(new Event('scroll'));
  };

  move(50);

  const byItself = scrollTo.mock.calls.length;

  const { finish } = swipe(screen.getByText('foo').element(), [
    [100, 100, 0],
    [100, 50, 10],
  ]);

  move(30);
  move(60);
  finish(20);
  move(80);
  move(90);

  const whileMoving = scrollTo.mock.calls.length - byItself;

  await expect.poll(() => viewport.offsetTop).toBe(0);

  expect({
    after: scrollTo.mock.calls.length - byItself,
    byItself,
    whileMoving,
  }).toEqual({ after: 1, byItself: 1, whileMoving: 0 });
});
