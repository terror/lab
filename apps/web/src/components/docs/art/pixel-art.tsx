import { useDark } from '@/lib/feel/dark';
import { useInView } from '@/lib/in-view';
import { useReduced } from '@/lib/media';
import { cn } from '@/lib/utils';
import { type ReactNode, useLayoutEffect, useState } from 'react';

import { type Ink, inkFor } from './ink';

const FRAME_MS = 80;

const POSE_SECONDS = 1.2;

export type Pen = (
  x: number,
  y: number,
  width: number,
  height: number,
  color: string
) => void;

export type Easel = {
  at: (x: number, y: number) => Pen;
  clip: (
    x: number,
    y: number,
    width: number,
    height: number,
    draw: () => void
  ) => void;
  ink: Ink;
  pen: Pen;
  posed: boolean;
  seconds: number;
};

function easel(
  context: CanvasRenderingContext2D,
  ink: Ink,
  posed: boolean,
  seconds: number
): Easel {
  const at =
    (left: number, top: number): Pen =>
    (x, y, width, height, color) => {
      context.fillStyle = color;

      context.fillRect(
        Math.round(left + x),
        Math.round(top + y),
        width,
        height
      );
    };

  return {
    at,
    clip: (x, y, width, height, draw) => {
      context.save();
      context.beginPath();
      context.rect(x, y, width, height);
      context.clip();
      draw();
      context.restore();
    },
    ink,
    pen: at(0, 0),
    posed,
    seconds,
  };
}

export type Label = {
  center?: boolean;
  name: string;
  width: number;
  x: number;
  y: number;
};

const LABEL_CELL = 2;

function largestCell(columns: number, width: number) {
  const cell = width / columns;

  return cell < LABEL_CELL ? cell : Math.min(4, Math.floor(cell));
}

export function Figure({
  columns,
  draw,
  labels,
  rows,
}: {
  columns: number;
  draw: (easel: Easel) => void;
  labels: readonly Label[];
  rows: number;
}) {
  const [room, setRoom] = useState<HTMLDivElement | null>(null);
  const [cell, setCell] = useState(1);

  useLayoutEffect(() => {
    if (!room) {
      return undefined;
    }

    const fit = () => setCell(largestCell(columns, room.clientWidth));

    fit();

    const observer = new ResizeObserver(fit);

    observer.observe(room);

    return () => observer.disconnect();
  }, [columns, room]);

  const shrink = Math.min(1, cell / LABEL_CELL);

  return (
    <div ref={setRoom}>
      <PixelArt cell={cell} columns={columns} draw={draw} rows={rows}>
        {labels.map(({ center, name, width, x, y }) => (
          <span
            key={name}
            className={cn(
              'absolute origin-top-left text-xs/4 font-medium sm:text-sm/4.5',
              center && 'text-center'
            )}
            style={{
              left: x * cell,
              scale: shrink < 1 ? shrink : undefined,
              top: y * cell,
              width: width * Math.max(cell, LABEL_CELL),
            }}
          >
            {name}
          </span>
        ))}
      </PixelArt>
    </div>
  );
}

export function PixelArt({
  cell,
  children,
  className,
  columns,
  draw,
  rows,
}: {
  cell: number;
  children?: ReactNode;
  className?: string;
  columns: number;
  draw: (easel: Easel) => void;
  rows: number;
}) {
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const dark = useDark();
  const visible = useInView(canvas, false);
  const moving = !useReduced() && visible;

  useLayoutEffect(() => {
    const context = canvas?.getContext('2d');

    if (!context) {
      return undefined;
    }

    const paint = (seconds: number) => {
      context.clearRect(0, 0, columns, rows);
      draw(easel(context, inkFor(dark), !moving, seconds));
    };

    if (!moving) {
      paint(POSE_SECONDS);

      return undefined;
    }

    let last = -Infinity;

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);

      if (now - last >= FRAME_MS) {
        last = now;
        paint(now / 1_000);
      }
    };

    let frame = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(frame);
  }, [canvas, columns, dark, draw, moving, rows]);

  return (
    <div
      className={cn('relative', className)}
      style={{ height: rows * cell, width: columns * cell }}
    >
      <canvas
        ref={setCanvas}
        aria-hidden
        className='block size-full'
        height={rows}
        style={{ imageRendering: 'pixelated' }}
        width={columns}
      />
      {children}
    </div>
  );
}
