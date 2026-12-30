import { tracePixels } from '@/lib/pixels';

const inks = {
  P: 'fill-white',
  a: 'fill-outfit-amber',
  c: 'fill-spark-coral',
  g: 'fill-outfit-green',
  i: 'fill-outfit-ice',
  k: 'fill-outfit-dark',
  l: 'fill-spark-yellow-wash',
  n: 'fill-outfit-brown',
  o: 'fill-muted-foreground/55',
  p: 'fill-outfit-purple',
  r: 'fill-outfit-red',
  s: 'fill-spark-blue',
  w: 'fill-outfit-trim',
  y: 'fill-spark-yellow',
};

function PixelArt({ rows, x, y }: { rows: string[]; x?: number; y?: number }) {
  return Object.entries(inks)
    .filter(([ink]) => rows.some((row) => row.includes(ink)))
    .map(([ink, color]) => (
      <path key={ink} className={color} d={tracePixels(rows, ink, { x, y })} />
    ));
}

export { PixelArt };
