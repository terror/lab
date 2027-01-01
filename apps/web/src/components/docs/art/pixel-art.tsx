import { useDark } from '@/lib/feel/dark';
import { useMoment } from '@/lib/feel/moment';
import { useInView } from '@/lib/in-view';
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
  seconds: number;
};

function easel(
  context: CanvasRenderingContext2D,
  ink: Ink,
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
    seconds,
  };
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
  const moving = useMoment('docs.picture').on && visible;

  useLayoutEffect(() => {
    const context = canvas?.getContext('2d');

    if (!context) {
      return undefined;
    }

    const paint = (seconds: number) => {
      context.clearRect(0, 0, columns, rows);
      draw(easel(context, inkFor(dark), seconds));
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
