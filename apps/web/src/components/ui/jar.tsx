import { PixelArt } from './pixel-art';

const lid = ['...kkkkkkkkkk...', '..kkkkkkkkkkkk..', '..wwwwwwwwwwww..'];

const wall = '.o............o.';

const fill = '.ollllllllllllo.';

const glass = [
  '..o..........o..',
  wall,
  wall,
  wall,
  ...Array.from({ length: 10 }, () => fill),
  '.oooooooooooooo.',
];

const contents = {
  bin: [
    '...rr...',
    'rrrrrrrr',
    '.kkkkkk.',
    '.kwkkwk.',
    '.kwkkwk.',
    '.kwkkwk.',
    '.kwkkwk.',
    '.kkkkkk.',
  ],
  fish: ['..sss..s', '.sksssss', 'sssssss.', '.sssssss', '..sss..s'],
  leaf: [
    '......gg',
    '...ggggg',
    '..gggPgg',
    '..ggPgg.',
    '.ggPggg.',
    '.gPggg..',
    '.Pggg...',
    'P.......',
  ],
};

type JarContents = keyof typeof contents;

function Jar({
  empty,
  holds,
  open,
}: {
  empty: boolean;
  holds: JarContents;
  open: boolean;
}) {
  const rows = contents[holds];

  return (
    <svg
      aria-hidden='true'
      className='block size-full overflow-visible'
      data-empty={empty || undefined}
      data-open={open || undefined}
      data-slot='jar'
      shapeRendering='crispEdges'
      viewBox='0 0 16 18'
    >
      <PixelArt rows={glass} y={3} />
      <g data-part='contents'>
        <PixelArt rows={rows} x={4} y={16 - rows.length} />
      </g>
      <g data-part='lid'>
        <PixelArt rows={lid} />
      </g>
    </svg>
  );
}

export { Jar, type JarContents };
