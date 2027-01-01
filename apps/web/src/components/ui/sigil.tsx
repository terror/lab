import { SIDE, sigil } from '@/lib/feel/sigil';
import { cn } from '@/lib/utils';
import * as React from 'react';

const sizes = {
  lg: { box: 40, cell: 8 },
  md: { box: 20, cell: 4 },
  sm: { box: 16, cell: 3 },
};

function Sigil({
  className,
  filled,
  seed,
  size = 'sm',
  style,
  ...props
}: Omit<React.ComponentProps<'svg'>, 'children'> & {
  filled?: number;
  seed: `app:${string}:${string}` | `connector:${string}`;
  size?: keyof typeof sizes;
}) {
  const cells = React.useMemo(() => {
    const pairs = sigil(seed);

    return pairs.flatMap((pair, index) =>
      pair.map((at) => ({ at, before: pairs.slice(0, index).flat().length }))
    );
  }, [seed]);

  const { box, cell } = sizes[size];

  const inset = (box - cell * SIDE) / 2;

  return (
    <svg
      aria-hidden='true'
      data-slot='sigil'
      className={cn(
        'shrink-0 overflow-visible forced-colors:text-[CanvasText]',
        className
      )}
      fill='currentColor'
      shapeRendering='crispEdges'
      style={{ height: box, width: box, ...style }}
      viewBox={`0 0 ${box} ${box}`}
      {...props}
    >
      {cells.map(({ at, before }) => (
        <rect
          key={at}
          className='transition-opacity duration-base motion-reduce:transition-none'
          height={cell}
          opacity={filled === undefined || before < filled ? 1 : 0}
          width={cell}
          x={inset + (at % SIDE) * cell}
          y={inset + Math.floor(at / SIDE) * cell}
        />
      ))}
    </svg>
  );
}

export { Sigil };
