import '@/index.css';
import { HomeFrame } from '@/components/ui/home-frame';
import { useHomeApps } from '@/lib/data/home-apps';
import {
  captureFrame,
  emulateTouch,
  renderWithRouter,
  stubFetch,
} from '@/test/helpers';
import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';

import { HomeBoard } from './home-board';

type Spot = { conversationId: number; place: object | null };

function Page() {
  const apps = useHomeApps(true).data?.apps ?? [];

  return (
    <div className='flex h-screen'>
      <HomeFrame above='foo' below={<HomeBoard apps={apps} leaving={false} />}>
        <div className='h-30' />
      </HomeFrame>
    </div>
  );
}

async function renderBoard() {
  let apps = [1, 2].map(
    (conversationId): Spot & { [key: string]: unknown } => ({
      artifactId: 'bar',
      conversationId,
      place: null,
      title: `foo ${conversationId}`,
    })
  );

  const saves: Record<number, object | null>[] = [];

  stubFetch(async ({ pathname }, init) => {
    if (init?.method === 'PATCH') {
      const moved: { apps: Spot[] } = await new Response(init.body).json();

      const places = Object.fromEntries(
        moved.apps.map(({ conversationId, place }) => [conversationId, place])
      );

      saves.push(places);

      apps = apps.map((app) => ({
        ...app,
        place: places[app.conversationId] ?? app.place,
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

function pull(element: HTMLElement | null, across: number, down: number) {
  const { x = 0, y = 0 } = element?.getBoundingClientRect() ?? {};

  if (element) {
    element.setPointerCapture = () => undefined;
  }

  const send = (type: string, clientX: number, clientY: number) =>
    element?.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        clientX,
        clientY,
        pointerId: 1,
      })
    );

  send('pointerdown', x + 5, y + 5);
  send('pointermove', x + 5 + across, y + 5 + down);
  send('pointerup', x + 5 + across, y + 5 + down);
}

test('an app is dragged by its name and resized by its corner or menu, and snaps to the grid', async () => {
  await page.viewport(1400, 1000);

  const { part, saves, screen } = await renderBoard();

  pull(part('home-tile-bar'), 20, 380);

  await expect
    .poll(() => saves)
    .toEqual([
      {
        1: { height: 3, width: 3, x: 0, y: 3 },
        2: { height: 3, width: 3, x: 3, y: 0 },
      },
    ]);

  pull(part('home-tile-corner'), -120, 130);

  await expect
    .poll(() => saves[1])
    .toEqual({ 1: { height: 4, width: 2, x: 0, y: 3 } });

  await userEvent.click(
    screen.getByRole('button', { name: 'Options for foo 2' })
  );
  await userEvent.click(screen.getByRole('menuitem', { name: 'Size' }));
  await userEvent.click(screen.getByRole('menuitemradio', { name: 'Small' }));

  await expect
    .poll(() => saves[2])
    .toEqual({ 2: { height: 2, width: 2, x: 3, y: 0 } });
});

test('an app takes up only the height it needs and keeps the room it was given', async () => {
  await page.viewport(1400, 1000);

  const ports = captureFrame();

  const { part, saves } = await renderBoard();

  await expect.poll(() => ports).toHaveLength(2);

  ports[0]?.postMessage({ height: 100, type: 'size' });

  await expect
    .poll(() => part('home-tile-bar')?.parentElement?.offsetHeight)
    .toBe(100);

  pull(part('home-tile-bar'), 380, 0);

  await expect
    .poll(() => saves)
    .toEqual([
      {
        1: { height: 3, width: 3, x: 3, y: 0 },
        2: { height: 3, width: 3, x: 3, y: 1 },
      },
    ]);
});

test('apps trade places from their menu on a phone', async () => {
  await page.viewport(390, 800);
  await emulateTouch();

  const { saves, screen } = await renderBoard();

  await userEvent.click(
    screen.getByRole('button', { name: 'Options for foo 1' })
  );
  await userEvent.click(screen.getByRole('menuitem', { name: 'Move down' }));

  await expect
    .poll(() => saves)
    .toEqual([
      {
        1: { height: 3, width: 3, x: 3, y: 0 },
        2: { height: 3, width: 3, x: 0, y: 0 },
      },
    ]);
});
