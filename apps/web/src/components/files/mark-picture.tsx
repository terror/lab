import { Button } from '@/components/ui/button';
import { notifyError } from '@/lib/feel/notify';
import { type PointerEvent, useRef, useState } from 'react';

type Point = { x: number; y: number };

const MAX_SIDE = 2000;

const SMALLEST = 0.01;

const OUTLINE = '#ff2d55';

function clamp(value: number) {
  return Math.min(1, Math.max(0, value));
}

function spread(values: number[]) {
  return Math.max(...values) - Math.min(...values);
}

function inside(event: PointerEvent<HTMLElement>): Point {
  const { height, left, top, width } =
    event.currentTarget.getBoundingClientRect();

  return {
    x: clamp((event.clientX - left) / width),
    y: clamp((event.clientY - top) / height),
  };
}

function covers(points: readonly Point[]) {
  return (
    points.length > 2 &&
    spread(points.map(({ x }) => x)) > SMALLEST &&
    spread(points.map(({ y }) => y)) > SMALLEST
  );
}

async function drawMarked(
  picture: HTMLImageElement,
  name: string,
  points: readonly Point[]
) {
  const { naturalHeight, naturalWidth } = picture;
  const scale = Math.min(1, MAX_SIDE / Math.max(naturalHeight, naturalWidth));
  const width = Math.round(naturalWidth * scale);
  const height = Math.round(naturalHeight * scale);

  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');

  if (!context) {
    throw new Error('No canvas');
  }

  context.drawImage(picture, 0, 0, width, height);
  context.beginPath();

  for (const { x, y } of points) {
    context.lineTo(x * width, y * height);
  }

  context.closePath();
  context.lineJoin = 'round';

  const line = Math.max(3, Math.max(width, height) * 0.006);

  for (const [style, thickness] of [
    ['white', line * 2],
    [OUTLINE, line],
  ] as const) {
    context.lineWidth = thickness;
    context.strokeStyle = style;
    context.stroke();
  }

  const type = 'image/png';

  return new File(
    [await canvas.convertToBlob({ type })],
    `${name.replace(/\.[a-z]+$/i, '')} marked.png`,
    { type }
  );
}

export function MarkPicture({
  name,
  onCancel,
  onMark,
  src,
}: {
  name: string;
  onCancel: () => void;
  onMark: (name: string, marked: File) => void;
  src: string;
}) {
  const picture = useRef<HTMLImageElement>(null);
  const [{ drawing, points }, setOutline] = useState<{
    drawing: boolean;
    points: Point[];
  }>({ drawing: false, points: [] });

  const marked = !drawing && covers(points);

  const finish = () =>
    setOutline((current) => ({
      drawing: false,
      points: covers(current.points) ? current.points : [],
    }));

  const use = async () => {
    if (!picture.current) {
      return;
    }

    try {
      onMark(name, await drawMarked(picture.current, name, points));
    } catch {
      notifyError('Couldn’t mark this picture. Try again.');
    }
  };

  const path = points.map(({ x, y }) => `${x},${y}`).join(' ');

  return (
    <>
      <div className='flex min-h-0 flex-1 items-center justify-center'>
        <div
          className='relative max-h-full cursor-crosshair touch-none overflow-hidden rounded-card select-none'
          data-slot='mark-picture'
          onPointerCancel={finish}
          onPointerDown={(event) => {
            if (event.button !== 0 || !event.isPrimary) {
              return;
            }

            event.currentTarget.setPointerCapture(event.pointerId);
            setOutline({ drawing: true, points: [inside(event)] });
          }}
          onPointerMove={(event) => {
            if (!event.isPrimary) {
              return;
            }

            const point = inside(event);

            setOutline((current) =>
              current.drawing
                ? { ...current, points: [...current.points, point] }
                : current
            );
          }}
          onPointerUp={finish}
        >
          <img
            ref={picture}
            alt={name}
            className='max-w-full object-contain'
            draggable={false}
            src={src}
            style={{ maxHeight: '75dvh' }}
          />
          <svg
            aria-hidden='true'
            className='pointer-events-none absolute inset-0 size-full'
            preserveAspectRatio='none'
            viewBox='0 0 1 1'
          >
            {[
              { stroke: 'white', strokeWidth: 6 },
              { stroke: OUTLINE, strokeWidth: 3 },
            ].map((style) => (
              <polygon
                key={style.stroke}
                {...style}
                fill={marked ? OUTLINE : 'none'}
                fillOpacity={0.08}
                points={path}
                strokeLinejoin='round'
                vectorEffect='non-scaling-stroke'
              />
            ))}
          </svg>
        </div>
      </div>
      <div className='flex flex-wrap items-center justify-end gap-2'>
        <p className='mr-auto text-sm text-muted-foreground'>
          Draw around the part to change.
        </p>
        <Button onClick={onCancel} type='button' variant='outline'>
          Cancel
        </Button>
        <Button disabled={!marked} onClick={() => void use()} type='button'>
          Add to message
        </Button>
      </div>
    </>
  );
}
