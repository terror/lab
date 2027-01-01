import { type Easel, Figure } from '../art/pixel-art';

const COLUMNS = 168;

const FLOOR = 50;

const WIDTH = 34;

const USED = 17;

const jars = [
  { height: 5, left: 'Too small for Lab', size: '4,096 tokens', x: 11 },
  { height: 27, left: 'About 12,000 left', size: '32,000', x: 67 },
  { height: 41, left: 'About 29,000 left', size: '49,152', x: 123 },
];

const labels = [
  {
    center: true,
    name: 'Lab’s instructions and tools',
    width: 54,
    x: 1,
    y: 18,
  },
];

function drawWater({ ink, pen, seconds }: Easel, x: number, height: number) {
  const top = FLOOR - height;

  for (let column = 0; column < WIDTH; column += 1) {
    const y =
      top + 2 + Math.round(Math.sin(seconds * 1.3 + column * 0.45) * 0.6);

    pen(x + column, y, 1, FLOOR - 1 - y, ink.blue);
  }

  for (let bubble = 0; bubble < 3; bubble += 1) {
    const risen = (seconds * 0.22 + bubble * 0.37) % 1;

    pen(
      x + 6 + bubble * 10,
      FLOOR - 3 - USED - Math.floor(risen * (height - USED - 5)),
      2,
      2,
      ink.glass
    );
  }
}

function drawJar(easel: Easel, x: number, height: number) {
  const { ink, pen, seconds } = easel;
  const top = FLOOR - height;
  const full = height <= USED;
  const sand = Math.min(height - 1, USED);

  pen(x - 1, top, WIDTH + 2, height, ink.outline);
  pen(x, top, WIDTH, height - 1, ink.glass);

  if (!full) {
    drawWater(easel, x, height);
  }

  pen(x, FLOOR - 1 - sand, WIDTH, sand, ink.yellow);

  for (let y = 0; y < sand - 3; y += 1) {
    for (let column = y % 2; column < WIDTH; column += 2) {
      pen(x + column, FLOOR - 2 - y, 1, 1, ink.deepYellow);
    }
  }

  if (!full) {
    return;
  }

  for (let column = 0; column < WIDTH; column += 1) {
    const heap = 2 + Math.round(Math.sin((column / WIDTH) * Math.PI) * 3);

    pen(x + column, top - heap, 1, heap, ink.yellow);
  }

  for (let spill = 1; spill < 10; spill += 1) {
    const heap = Math.max(1, 3 - Math.floor(spill / 3));

    pen(x - spill, FLOOR - heap, 1, heap, ink.yellow);
    pen(x + WIDTH - 1 + spill, FLOOR - heap, 1, heap, ink.yellow);
  }

  const fallen = Math.floor(seconds * 7) % 5;

  pen(x - 2, top + fallen, 1, 2, ink.yellow);
  pen(x + WIDTH + 1, top + ((fallen + 2) % 5), 1, 2, ink.yellow);
}

function draw(easel: Easel) {
  for (const { height, x } of jars) {
    drawJar(easel, x, height);
  }

  easel.pen(0, FLOOR, COLUMNS, 2, easel.ink.steel);
}

export function RoomPicture() {
  return (
    <div className='py-2'>
      <Figure columns={COLUMNS} draw={draw} labels={labels} rows={52} />
      <ul className='mt-2.5 grid grid-cols-3 text-center text-sm/5'>
        {jars.map(({ left, size }) => (
          <li key={size} className='px-1'>
            <span className='block font-medium'>{size}</span>
            <span className='block text-balance text-muted-foreground'>
              {left}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
