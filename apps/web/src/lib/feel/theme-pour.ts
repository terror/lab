import { moments } from './moments';

const CELL = 8;

const SWEEP = moments['theme.pour'].ms / 2;

const dither = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(
  (step) => (step + 0.5) / 16
);

export function poured(
  column: number,
  row: number,
  rows: number,
  progress: number
) {
  const edge = rows / 2;
  const depth = progress * (rows + edge) - row;

  return depth > (dither[(row % 4) * 4 + (column % 4)] ?? 0) * edge;
}

export function pour(dark: boolean, reveal: () => void) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');

  if (!context) {
    reveal();

    return undefined;
  }

  const columns = Math.ceil(window.innerWidth / CELL);
  const rows = Math.ceil(window.innerHeight / CELL);

  canvas.ariaHidden = 'true';
  canvas.className =
    'pointer-events-none fixed top-0 left-0 z-[2147483647] max-w-none [image-rendering:pixelated]';
  canvas.height = rows;
  canvas.style.height = `${rows * CELL}px`;
  canvas.style.width = `${columns * CELL}px`;
  canvas.width = columns;

  const image = context.createImageData(columns, rows);

  image.data.fill(dark ? 10 : 255);

  let frame = 0;

  const sweep = (filling: boolean, onEnd: () => void) => {
    let began: number | undefined;

    const draw = (now: number) => {
      began ??= now;

      const progress = Math.min((now - began) / SWEEP, 1);

      for (let cell = 0; cell < columns * rows; cell += 1) {
        const covered = poured(
          cell % columns,
          Math.floor(cell / columns),
          rows,
          progress
        );

        image.data[cell * 4 + 3] = covered === filling ? 255 : 0;
      }

      context.putImageData(image, 0, 0);

      if (progress < 1) {
        frame = requestAnimationFrame(draw);
      } else {
        onEnd();
      }
    };

    frame = requestAnimationFrame(draw);
  };

  document.body.append(canvas);

  sweep(true, () => {
    reveal();
    sweep(false, () => canvas.remove());
  });

  return () => {
    cancelAnimationFrame(frame);
    canvas.remove();
  };
}
