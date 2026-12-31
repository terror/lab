import '@/index.css';
import { HomeFrame } from '@/components/ui/home-frame';
import { useHomeApps } from '@/lib/data/home-apps';
import {
  captureFrame,
  emulateTouch,
  renderWithRouter,
  stubFetch,
} from '@/test/helpers';
import { LazyMotion, domAnimation } from 'motion/react';
import { expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';

import { HomeBoard } from './home-board';

type Spot = { conversationId: number; spot: object };

function Page() {
  const apps = useHomeApps(true).data?.apps ?? [];

  return (
    <LazyMotion features={domAnimation}>
      <div className='flex h-screen'>
        <HomeFrame
          above='foo'
          below={<HomeBoard apps={apps} leaving={false} />}
        >
          <div className='h-30' />
        </HomeFrame>
      </div>
    </LazyMotion>
  );
}

async function renderBoard() {
  let apps = [1, 2].map((conversationId) => ({
    artifactId: 'bar',
    conversationId,
    spots: { phone: null, wide: null },
    title: `foo ${conversationId}`,
  }));

  const saves: Record<number, object>[] = [];

  stubFetch(async ({ pathname }, init) => {
    if (init?.method === 'PATCH') {
      const moved: { apps: Spot[]; screen: string } = await new Response(
        init.body
      ).json();

      const spots = Object.fromEntries(
        moved.apps.map(({ conversationId, spot }) => [conversationId, spot])
      );

      saves.push(spots);

      apps = apps.map((app) => ({
        ...app,
        spots: {
          ...app.spots,
          [moved.screen]: spots[app.conversationId] ?? app.spots.wide,
        },
      }));
    }

    if (pathname === '/api/conversations/home' && init?.method === 'GET') {
      return Response.json({ apps });
    }

    return pathname.endsWith('/bar')
      ? Response.json({
          chat: true,
          content: '<p>baz</p>',
          guest: false,
          kit: 1,
          owned: true,
          title: 'foo',
          version: 1,
        })
      : new Response(null, { status: 204 });
  });

  const { screen } = await renderWithRouter(Page);

  await expect
    .element(screen.getByRole('button', { name: 'Options for foo 1' }))
    .toBeInTheDocument();

  const part = (slot: string) =>
    screen.container.querySelector<HTMLElement>(`[data-slot=${slot}]`);

  return { part, saves, screen };
}

function pointer(element: HTMLElement | null, pointerId: number) {
  const { x = 0, y = 0 } = element?.getBoundingClientRect() ?? {};

  if (element) {
    element.setPointerCapture = () => undefined;
  }

  return (phase: 'down' | 'move' | 'up', across = 0, down = 0) =>
    (element?.isConnected ? element : window).dispatchEvent(
      new PointerEvent(`pointer${phase}`, {
        bubbles: true,
        clientX: x + 5 + across,
        clientY: y + 5 + down,
        pointerId,
      })
    );
}

function pull(element: HTMLElement | null, across: number, down: number) {
  const send = pointer(element, 1);

  send('down');
  send('move', across, down);
  send('up', across, down);
}

test('an app is dragged by its name and resized by its corner or menu', async () => {
  await page.viewport(1400, 1000);

  const { part, saves, screen } = await renderBoard();

  pull(part('home-tile-bar'), 30, 401);

  await expect
    .poll(() => saves)
    .toEqual([
      {
        1: { height: 360, width: 360, x: 30, y: 401 },
        2: { height: 360, width: 360, x: 376, y: 0 },
      },
    ]);

  await expect
    .poll(() => part('home-tile')?.getBoundingClientRect().width)
    .toBe(360);

  pull(part('home-tile-corner'), -120, 130);

  await expect
    .poll(() => saves[1])
    .toEqual({ 1: { height: 490, width: 240, x: 30, y: 401 } });

  await userEvent.click(
    screen.getByRole('button', { name: 'Options for foo 2' })
  );
  await userEvent.click(screen.getByRole('menuitem', { name: 'Size' }));
  await userEvent.click(screen.getByRole('menuitemradio', { name: 'Small' }));

  await expect
    .poll(() => saves[2])
    .toEqual({ 2: { height: 232, width: 232, x: 376, y: 0 } });
});

test('an app takes up only the height it needs and keeps the room it was given', async () => {
  await page.viewport(1400, 1000);

  const ports = captureFrame();

  const { part, saves } = await renderBoard();

  await expect.poll(() => ports).toHaveLength(2);

  ports[0]?.postMessage({ height: 100, type: 'size' });

  await expect.poll(() => part('home-tile')?.offsetHeight).toBe(100);

  pull(part('home-tile-bar'), 30, 201);

  await expect
    .poll(() => saves)
    .toEqual([
      {
        1: { height: 360, width: 360, x: 0, y: 201 },
        2: { height: 360, width: 360, x: 376, y: 0 },
      },
    ]);
});

function grabs(port: MessagePort | undefined, touch: boolean) {
  return (phase: string, y: number) =>
    port?.postMessage({
      free: false,
      left: 5,
      phase,
      top: 5,
      touch,
      type: 'grab',
      x: 0,
      y,
    });
}

function grab(port: MessagePort | undefined, touch: boolean, by: number[]) {
  const send = grabs(port, touch);

  send('start', 0);
  by.forEach((y) => send('move', y));
  send('drop', by.at(-1) ?? 0);
}

test('an app is dragged from inside it', async () => {
  await page.viewport(1400, 1000);

  const ports = captureFrame();

  const { saves } = await renderBoard();

  await expect.poll(() => ports).toHaveLength(2);

  grab(ports[0], false, [401]);

  await expect
    .poll(() => saves)
    .toEqual([
      {
        1: { height: 360, width: 360, x: 0, y: 401 },
        2: { height: 360, width: 360, x: 376, y: 0 },
      },
    ]);
});

function pause() {
  return new Promise((resolve) => setTimeout(resolve, 100));
}

test('an unfinished drag ends when another starts or the board goes away', async () => {
  await page.viewport(1400, 1000);

  const ports = captureFrame();

  const { screen } = await renderBoard();

  await expect.poll(() => ports).toHaveLength(2);

  const scroll = vi
    .spyOn(Element.prototype, 'scrollBy')
    .mockImplementation(() => undefined);

  const scrolls = async () => {
    await pause();
    scroll.mockClear();
    await pause();

    return scroll.mock.calls.length > 0;
  };

  const [first, second] = ports.map((port) => grabs(port, false));

  first?.('start', 0);
  first?.('move', 2000);

  const seen = [await scrolls()];

  second?.('start', 0);
  second?.('drop', 0);
  seen.push(await scrolls());

  second?.('start', 0);
  second?.('move', 2000);
  seen.push(await scrolls());

  await screen.unmount();
  seen.push(await scrolls());

  expect(seen).toEqual([true, false, true, false]);
});

test('a drag by an app’s name ends unsaved when another starts or the board goes away', async () => {
  await page.viewport(1400, 1000);

  const { saves, screen } = await renderBoard();

  const [first, second] = [
    ...screen.container.querySelectorAll<HTMLElement>(
      '[data-slot=home-tile-bar]'
    ),
  ].map((bar, index) => pointer(bar, index));

  first?.('down');
  first?.('move', 30, 401);
  second?.('down');
  second?.('move', 0, 900);
  first?.('up', 30, 401);
  second?.('up', 0, 900);

  await expect.poll(() => saves).toHaveLength(1);

  expect(saves[0]).toMatchObject({ 1: { x: 0, y: 0 }, 2: { y: 900 } });

  first?.('down');
  first?.('move', 30, 401);

  await screen.unmount();

  first?.('up', 30, 401);

  await pause();

  expect(saves).toHaveLength(1);
});

test('a drag goes on when another app is touched', async () => {
  await page.viewport(1400, 1000);

  const { saves, screen } = await renderBoard();

  const [first, second] = [
    ...screen.container.querySelectorAll<HTMLElement>(
      '[data-slot=home-tile-bar]'
    ),
  ].map((bar, index) => pointer(bar, index));

  first?.('down');
  first?.('move', 0, 900);
  second?.('down');
  second?.('up');
  first?.('move', 0, 901);
  first?.('up', 0, 901);

  await expect.poll(() => saves).toHaveLength(1);
});

test('apps stay below the message box unless one is dragged', async () => {
  const { screen } = await renderBoard();

  const list = screen.getByRole('list', { name: 'Apps' }).element();

  expect(getComputedStyle(list).isolation).toBe('isolate');
});

test('holding an app on a phone lets you arrange them all until you are done', async () => {
  await page.viewport(390, 800);
  await emulateTouch();

  const ports = captureFrame();

  const { part, saves, screen } = await renderBoard();

  await expect.poll(() => ports).toHaveLength(2);

  grab(ports[0], true, []);

  const done = screen.getByRole('button', { name: 'Done' });

  await expect.element(done).toBeVisible();

  await expect
    .poll(() =>
      screen.container.querySelectorAll('[data-slot=home-tile-cover]')
    )
    .toHaveLength(2);

  expect(done.element().getBoundingClientRect().right).toBeLessThanOrEqual(
    part('home-tile-bar')?.getBoundingClientRect().left ?? 0
  );

  pull(part('home-tile-cover'), 0, 376);

  await expect
    .poll(() => saves)
    .toEqual([
      {
        1: { height: 360, width: 360, x: 0, y: 376 },
        2: { height: 360, width: 360, x: 0, y: 0 },
      },
    ]);

  await userEvent.click(
    screen.getByRole('button', { name: 'Options for foo 1' })
  );
  await userEvent.click(screen.getByRole('menuitem', { name: 'Move up' }));

  await expect
    .poll(() => saves[1])
    .toEqual({
      1: { height: 360, width: 360, x: 0, y: 0 },
      2: { height: 360, width: 360, x: 0, y: 376 },
    });

  await userEvent.click(done);

  expect(part('home-tile-cover')).toBeNull();
});
