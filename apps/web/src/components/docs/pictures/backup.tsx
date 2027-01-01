import type { Ink } from '../art/ink';
import { type Easel, Figure, type Pen } from '../art/pixel-art';
import { STREET } from '../art/street';
import { rowsOf } from '../blocks';
import { Markdown } from '../prose';

const FLOOR = 50;

function jar({ ink, pen, seconds }: Easel) {
  const bob = (offset: number) => Math.round(Math.sin(seconds * 1.4 + offset));

  pen(10, 5, 36, 4, ink.outline);
  pen(8, 9, 40, 41, ink.outline);
  pen(9, 9, 38, 40, ink.glass);

  const talk = 14 + bob(0);

  pen(13, talk, 14, 9, ink.coral);
  pen(15, talk + 9, 2, 2, ink.coral);
  pen(15, talk + 3, 9, 1, ink.white);
  pen(15, talk + 5, 6, 1, ink.white);

  const file = 15 + bob(1.5);

  pen(32, file, 11, 13, ink.outline);
  pen(33, file + 1, 9, 11, ink.white);

  for (const line of [3, 5, 7]) {
    pen(35, file + line, 5, 1, ink.silver);
  }

  const app = 32 + bob(3);

  pen(13, app, 13, 12, ink.blue);
  pen(15, app + 3, 2, 2, ink.yellow);
  pen(18, app + 3, 6, 1, ink.white);
  pen(15, app + 7, 2, 2, ink.yellow);
  pen(18, app + 7, 6, 1, ink.white);

  const knob = 35 + bob(4.5);

  pen(31, knob, 13, 2, ink.steel);
  pen(38, knob - 1, 3, 4, ink.yellow);
  pen(31, knob + 6, 13, 2, ink.steel);
  pen(33, knob + 5, 3, 4, ink.coral);
}

function envFile(pen: Pen, ink: Ink, seconds: number) {
  pen(71, 14, 26, 32, ink.outline);
  pen(72, 15, 24, 30, ink.screen);
  pen(75, 19, 12, 2, ink.steel);

  for (const [line, width] of [16, 13, 17].entries()) {
    pen(75, 25 + line * 4, width, 1, ink.silver);
  }

  const turn = Math.floor(seconds * 1.5) % 3 === 0 ? 1 : 0;

  pen(85, 33 - turn, 9, 9, ink.yellow);
  pen(88, 36 - turn, 3, 3, ink.screen);
  pen(94, 36 - turn, 11, 3, ink.yellow);
  pen(99, 39 - turn, 2, 3, ink.yellow);
  pen(103, 39 - turn, 2, 2, ink.yellow);
}

function computer(pen: Pen, ink: Ink) {
  pen(123, 44, 36, 2, ink.silver);
  pen(127, 46, 2, 4, ink.mist);
  pen(153, 46, 2, 4, ink.mist);
  pen(128, 19, 26, 19, ink.steel);
  pen(129, 20, 24, 17, ink.mist);
  pen(138, 38, 6, 4, ink.steel);
  pen(134, 42, 14, 2, ink.steel);

  for (const [index, height] of [6, 10, 4, 8].entries()) {
    pen(133 + index * 4, 34 - height, 3, height, ink.silver);
  }
}

function draw(easel: Easel) {
  const { ink, pen, seconds } = easel;

  pen(0, FLOOR, STREET, 2, ink.steel);
  jar(easel);
  envFile(pen, ink, seconds);
  computer(pen, ink);
}

export function BackupPicture({ source }: { source: string }) {
  const [heads = [], , texts = []] = rowsOf(source);

  return (
    <div className='py-2'>
      <Figure columns={STREET} draw={draw} labels={[]} rows={52} />
      <ul className='mt-3 grid grid-cols-3 gap-x-4'>
        {heads.map((name, index) => (
          <li key={name} className='text-sm/5 text-pretty sm:text-base/6'>
            <span className='mb-1 block font-medium'>{name}</span>
            <div className='text-muted-foreground'>
              <Markdown>{texts[index] ?? ''}</Markdown>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
