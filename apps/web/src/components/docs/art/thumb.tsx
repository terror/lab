import { PixelArt } from './pixel-art';
import type { study } from './things';

const ROOM = { height: 44, width: 52 };

const SHIFT = 2;

export function Thumb({
  cell = 2,
  thing,
}: {
  cell?: number;
  thing: typeof study;
}) {
  return (
    <PixelArt
      cell={cell}
      className='shrink-0'
      columns={ROOM.width}
      draw={({ at, ink, pen, seconds }) => {
        pen(0, 0, ROOM.width, ROOM.height, ink.room);
        pen(0, ROOM.height - 2, ROOM.width, 2, ink.floor);
        thing({ ink, lit: false, pen: at(-SHIFT, 0), seconds });
      }}
      rows={ROOM.height}
    />
  );
}
