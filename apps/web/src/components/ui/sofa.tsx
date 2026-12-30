import { tracePixels } from '@/lib/pixels';
import { cn } from '@/lib/utils';

const inks = {
  b: 'fill-outfit-blue',
  i: 'fill-outfit-ice',
  k: 'fill-outfit-dark',
  s: 'fill-spark-blue',
};

const rows = [
  '..ssssssssssss..',
  '.ssssssbbssssss.',
  '.ssssssbbssssss.',
  'sssbbbbbbbbbbsss',
  'sssbiiiiiiiibsss',
  'sssbssssssssbsss',
  'ssssssssssssssss',
  '.bbbbbbbbbbbbbb.',
  '..kk........kk..',
];

function Sofa({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden='true'
      data-slot='sofa'
      className={cn('shrink-0', className)}
      shapeRendering='crispEdges'
      viewBox='0 0 16 9'
    >
      {Object.entries(inks).map(([ink, color]) => (
        <path key={ink} className={color} d={tracePixels(rows, ink)} />
      ))}
    </svg>
  );
}

export { Sofa };
