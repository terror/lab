import { tracePixels } from '@/lib/pixels';

const inks = ['d', 'g', 'h', 'l', 'n', 'r', 't', 'w', 'y'];

const rows = [
  'nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn',
  'nnnnnnnnnnwnnnnnnnnnnnnnnnnnnnnnnnnnnnnn',
  'nnnnnnnnnnnnnnnnnnnwnnnnnnnnnnnnnnnntnnn',
  'nnnwnnnnnnnnnnnnnnnnnnnnnnnnnnntntnnnwnn',
  'nnnnnnnnnnnnnnnnnnnnnnnnnnnntntntnnnnnnn',
  'nnnnnnnnnnnnnnnnnnnnnnnnntntntnnnnnnnnnn',
  'nnnnnnnnnnnnnnnnnnnnntttyntntnnnnnnnnnnn',
  'nnnnnnnnnnnnnnnnnttttyyyntnnnnnnnnnnnnnn',
  'nnnnnnnnnyyyyyttttyyyyytnnnnnnnnnnnnnnnn',
  'nnnnnnnnyyyyyyytyyyyttnnnnnnnnnnnnnnnnnn',
  'nnnnnnnnyylllyyyytttnnnnnnnnnnnnnnnnnnwn',
  'nnnnnnnnyylllyytttnnnnnnnnnnwnnnnnnnnnnn',
  'nnnnnnnwyylllyytnnnnnnnnnnnnnnnnnnnnnnnn',
  'nnnnnnnnyyyyyyynnnnnnnnnnnnnnnnnnnnnnnnn',
  'nnnnnnnnnyyyyynnnnnnnnnwnnnnnnnnnnnnnnnn',
  'nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnwnnnnn',
  'dddddddddddddddddddddddddddddddddddddddd',
  'ddwddddddddddddddwdddddddddddddddddddddd',
  'ddddddddddddddddddddddddddddrrdddddddddd',
  'dddddddddddddddddddddddddddrrrrddrdddddd',
  'ddddddddddddddddddddddddddrrrrrrrrdddddd',
  'hhhhhhhhhhhhhhhhhhhggghhhrrrrrrrrrrhhhhh',
  'hhhhhhhhhhhhhhhgggggggggggrrrrrrrrhhhhhh',
  'gghhhhhhhhhhggggggggggggggrllrrllrhhhhhg',
  'gggggghhhgggggggggggggggggrllrrllrhggggg',
  'gggggggrrrrrrrrrrrrrrrggggrrrrrrrrgggggg',
  'gggrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrgggggg',
  'rrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrr',
  'rrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrr',
  'rrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrr',
];

const COMET_PRINTS = 3;

function CometPrint({ version }: { version: number }) {
  return (
    <svg
      aria-label='A comet over a house with lit windows'
      className='size-full'
      data-slot='comet-print'
      data-version={version % COMET_PRINTS}
      preserveAspectRatio='xMidYMid slice'
      role='img'
      shapeRendering='crispEdges'
      viewBox='0 0 40 30'
    >
      {inks.map((ink) => (
        <path key={ink} d={tracePixels(rows, ink)} data-ink={ink} />
      ))}
    </svg>
  );
}

export { CometPrint };
