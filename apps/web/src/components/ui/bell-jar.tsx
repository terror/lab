import { PixelArt } from './pixel-art';

const base = [
  '.nnnnnnnnnnnnnnnnnn.',
  '.nnnnnnnnnnnnnnnnnn.',
  '...aaaaaaaaaaaaaa...',
];

const bell = [
  '.........yy.........',
  '........yyyy........',
  '.......yyyyyy.......',
  '......yyPyyyyy......',
  '......yPyyyyyy......',
  '......yPyyyyyy......',
  '......yyyyyyyy......',
  '......yyyyyyyy......',
  '.....yyyyyyyyyy.....',
  '.....aaaaaaaaaa.....',
  '.........nn.........',
];

const wall = '..o..............o..';

const dome = [
  '.......oooooo.......',
  '.....oo......oo.....',
  '....o..........o....',
  '...o..PP........o...',
  '..o..P...........o..',
  '..o..P...........o..',
  ...Array.from({ length: 11 }, () => wall),
];

function BellJar({ open, ringing }: { open: boolean; ringing: boolean }) {
  return (
    <svg
      aria-hidden='true'
      className='block size-full overflow-visible'
      data-open={open || undefined}
      data-ringing={ringing || undefined}
      data-slot='bell-jar'
      shapeRendering='crispEdges'
      viewBox='0 0 20 20'
    >
      <PixelArt rows={base} y={17} />
      <g data-part='bell'>
        <PixelArt rows={bell} y={6} />
      </g>
      <g data-part='dome'>
        <PixelArt rows={dome} />
      </g>
    </svg>
  );
}

export { BellJar };
