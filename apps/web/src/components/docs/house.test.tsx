import '@/index.css';
import { renderWithRouter } from '@/test/helpers';
import { expect, test } from 'vitest';

import { House, hasRoom } from './house';
import { docs } from './pages';

const rooms = docs.sections.flatMap(({ pages }) => pages).filter(hasRoom);

test('the walls around a room belong to a room, so its light holds while the pointer crosses to the next', async () => {
  const { screen } = await renderWithRouter(() => <House pages={rooms} />);

  const room = screen.container.querySelector(
    'a[href="/docs/using/first-steps"]'
  );

  const { height, left, top, width } = room?.getBoundingClientRect() ?? {
    height: 0,
    left: 0,
    top: 0,
    width: 0,
  };

  const walked = (across: number, down: number) =>
    Array.from({ length: width }, (_, step) =>
      document
        .elementFromPoint(
          left + width / 2 + across * step,
          top + height / 2 + down * step
        )
        ?.closest('a')
        ?.getAttribute('href')
    );

  expect(new Set(walked(1, 0))).toEqual(
    new Set(['/docs/using/first-steps', '/docs/using/chat'])
  );

  expect(walked(0, 1)).not.toContain(undefined);
});
