const CELL = 2;

const inks = {
  b: 'fill-outfit-blue',
  c: 'fill-spark-coral',
  k: 'fill-outfit-dark',
  r: 'fill-outfit-red',
  s: 'fill-spark-blue',
  w: 'fill-outfit-trim',
  y: 'fill-spark-yellow',
};

type Art = {
  part: 'blue' | 'coral' | 'yellow';
  rows: string[];
  x: number;
  y: number;
};

const outfits = {
  'bunny-ears': {
    part: 'coral',
    rows: [
      '.w....w.',
      'www..www',
      'wcw..wcw',
      'wcw..wcw',
      'wcw..wcw',
      '.ww..ww.',
      '.ww..ww.',
    ],
    x: 8,
    y: -12,
  },
  candle: {
    part: 'coral',
    rows: ['yy', 'yy', 'ww', 'rr', 'ww', 'rr', 'ww'],
    x: 14,
    y: -12,
  },
  goggles: {
    part: 'blue',
    rows: ['kkkk..kkkk', 'kwwkkkkwwk', 'kwwkkkkwwk', 'kkkk..kkkk'],
    x: 6,
    y: 18,
  },
  heart: {
    part: 'coral',
    rows: ['.rr.rr.', 'rrrrrrr', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...'],
    x: 9,
    y: -13,
  },
  nightcap: {
    part: 'coral',
    rows: [
      '...bbbb...',
      '..bbbbbb..',
      '..bbbbbbww',
      '.bbbbbb.ww',
      'wwwwwwww..',
      'wwwwwwww..',
    ],
    x: 8,
    y: -10,
  },
  'party-hat': {
    part: 'coral',
    rows: ['..ww..', '..ss..', '..yy..', '.ssss.', '.yyyy.', 'ssssss'],
    x: 10,
    y: -10,
  },
  rosette: {
    part: 'yellow',
    rows: ['.rrr.', 'rrwrr', 'rwwwr', 'rrwrr', '.rrr.', '.r.r.', '.r.r.'],
    x: 16,
    y: 16,
  },
  'santa-hat': {
    part: 'coral',
    rows: [
      '...rrrr...',
      '..rrrrrr..',
      '..rrrrrrww',
      '.rrrrrr.ww',
      'wwwwwwww..',
      'wwwwwwww..',
    ],
    x: 8,
    y: -10,
  },
  'witch-hat': {
    part: 'coral',
    rows: [
      '......kkk...',
      '.....kkk....',
      '....kkkk....',
      '...kkkkkk...',
      '...yyyyyy...',
      '..kkkkkkkk..',
      'kkkkkkkkkkkk',
    ],
    x: 4,
    y: -12,
  },
} satisfies Record<string, Art>;

type OutfitName = keyof typeof outfits;

const outfitNames = Object.keys(outfits) as OutfitName[];

function trace({ rows, x, y }: Art, ink: string) {
  return rows
    .flatMap((row, line) =>
      [...row.matchAll(new RegExp(`${ink}+`, 'g'))].map(({ 0: run, index }) => {
        const width = run.length * CELL;

        return `M${x + index * CELL} ${y + line * CELL}h${width}v${CELL}h-${width}z`;
      })
    )
    .join('');
}

function Outfit({ name }: { name: OutfitName }) {
  const art = outfits[name];

  return (
    <g data-outfit={name} data-part={art.part}>
      {Object.entries(inks).map(([ink, className]) => (
        <path key={ink} className={className} d={trace(art, ink)} />
      ))}
    </g>
  );
}

export { Outfit, type OutfitName, outfitNames };
