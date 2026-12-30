import { type BenchPictureName, benchPictures } from './bench-pictures';
import { PixelArt } from './pixel-art';

function BenchPicture({ name }: { name: BenchPictureName }) {
  const rows = benchPictures[name];

  return (
    <svg
      aria-hidden='true'
      className='block size-full'
      data-slot='bench-picture'
      shapeRendering='crispEdges'
      viewBox={`0 0 16 ${rows.length}`}
    >
      <PixelArt rows={rows} />
    </svg>
  );
}

export { BenchPicture };
