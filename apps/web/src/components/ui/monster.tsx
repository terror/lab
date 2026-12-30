import { tracePixels } from '@/lib/pixels';
import { cn } from '@/lib/utils';

const inks = {
  c: 'fill-spark-coral',
  k: 'fill-outfit-dark',
  r: 'fill-outfit-red',
  w: 'fill-outfit-trim',
  y: 'fill-spark-yellow',
};

const TALLEST = 26;

const HEAD = [
  '..yy..........yy..',
  '..yy..........yy..',
  '..yyy........yyy..',
  '...cccccccccccc...',
  '..cccccccccccccc..',
  '.cccccccccccccccc.',
];

const eyeRows = {
  open: ['.cccwwwccccwwwccc.', '.cccwkkccccwkkccc.', '.cccwkkccccwkkccc.'],
  shut: ['.cccccccccccccccc.', '.ccckkkcccckkkccc.', '.cccccccccccccccc.'],
};

const mouthRows = {
  chewing: [
    '.cccccccccccccccc.',
    '.cccccccccccccccc.',
    '.cccckkkkkkkkcccc.',
    '.cccccccccccccccc.',
  ],
  happy: [
    '.cccccccccccccccc.',
    '.ccckcccccccckccc.',
    '.cccckkkkkkkkcccc.',
    '.cccccccccccccccc.',
  ],
  hungry: [
    '.cccccccccccccccc.',
    '.cccckkkkkkkkcccc.',
    '.ccckcccccccckccc.',
    '.cccccccccccccccc.',
  ],
  open: [
    '.ccckkkkkkkkkkccc.',
    '.ccckwkkwwkkwkccc.',
    '.ccckkkrrrrkkkccc.',
    '.ccckkkkkkkkkkccc.',
  ],
};

const PLAIN = '.cccccccccccccccc.';

const ARMS = 'cccccyyyyyyyyccccc';

const BELLY = '.ccccyyyyyyyycccc.';

const FEET = [
  PLAIN,
  '..cccccccccccccc..',
  '..cccc......cccc..',
  '..rrrr......rrrr..',
];

function Monster({
  className,
  eaten,
  eyes,
  fed = false,
  label,
  mouth,
}: {
  className?: string;
  eaten: number;
  eyes: keyof typeof eyeRows;
  fed?: boolean;
  label?: string;
  mouth: keyof typeof mouthRows;
}) {
  const rows = [
    ...HEAD,
    ...eyeRows[eyes],
    PLAIN,
    ...mouthRows[mouth],
    ARMS,
    ...Array.from({ length: 1 + eaten }, () => BELLY),
    ...FEET,
  ];

  return (
    <svg
      aria-hidden={label === undefined}
      aria-label={label}
      data-fed={fed || undefined}
      data-slot='monster'
      className={cn('shrink-0 overflow-visible', className)}
      role={label && 'img'}
      shapeRendering='crispEdges'
      viewBox={`0 0 18 ${TALLEST}`}
    >
      {Object.entries(inks).map(([ink, color]) => (
        <path
          key={ink}
          className={color}
          d={tracePixels(rows, ink, { y: TALLEST - rows.length })}
        />
      ))}
    </svg>
  );
}

export { Monster };
