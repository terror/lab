import { tracePixels } from '@/lib/pixels';
import { keysOf } from '@/lib/utils';
import { useEffect, useRef } from 'react';

const CELL = 2;

const inks = {
  a: 'fill-outfit-amber',
  b: 'fill-outfit-blue',
  c: 'fill-spark-coral',
  f: 'fill-muted',
  g: 'fill-outfit-green',
  h: 'fill-background',
  i: 'fill-outfit-ice',
  k: 'fill-outfit-dark',
  m: 'fill-muted-foreground/30',
  n: 'fill-outfit-brown',
  o: 'fill-muted-foreground',
  p: 'fill-outfit-purple',
  r: 'fill-outfit-red',
  s: 'fill-spark-blue',
  v: 'fill-spark-blue-wash',
  w: 'fill-outfit-trim',
  y: 'fill-spark-yellow',
};

type Piece = {
  delay?: number;
  motion?:
    | 'blink'
    | 'bob'
    | 'drip'
    | 'fall'
    | 'flap'
    | 'float'
    | 'spin'
    | 'stroll'
    | 'sway';
  origin?: 'bottom' | 'left' | 'right' | 'top';
  part?: 'blue' | 'coral' | 'yellow';
  react?: 'grow' | 'lift' | 'show';
  rows: string[];
  x: number;
  y: number;
};

type Look = { name: string; pieces: Piece[] };

const outfits = {
  'bunny-ears': {
    part: 'coral',
    origin: 'bottom',
    react: 'grow',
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
    origin: 'bottom',
    react: 'grow',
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
    react: 'lift',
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
    react: 'lift',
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
    react: 'lift',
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
} satisfies Record<string, Piece>;

type OutfitName = keyof typeof outfits;

const outfitNames = keysOf(outfits);

function lookOf(name: OutfitName): Look {
  return { name, pieces: [outfits[name]] };
}

function Outfit({ look, pace }: { look: Look; pace: number }) {
  const root = useRef<SVGGElement>(null);

  useEffect(() => {
    for (const animation of root.current?.getAnimations({ subtree: true }) ??
      []) {
      if (animation instanceof CSSAnimation) {
        animation.updatePlaybackRate(pace);
      }
    }
  }, [pace]);

  return (
    <g ref={root} data-lively={pace > 1 || undefined} data-outfit={look.name}>
      {look.pieces.map(
        ({ delay = 0, motion, origin, part, react, rows, x, y }) => (
          <g key={`${x} ${y} ${rows.join(' ')}`} data-part={part}>
            <g data-react={react} style={{ transformOrigin: origin }}>
              <g
                data-motion={motion}
                style={{
                  animationDelay: `${delay}s`,
                  transformOrigin: origin,
                }}
              >
                {Object.entries(inks).map(([ink, className]) => (
                  <path
                    key={ink}
                    className={className}
                    d={tracePixels(rows, ink, { cell: CELL, x, y })}
                  />
                ))}
              </g>
            </g>
          </g>
        )
      )}
    </g>
  );
}

export {
  CELL,
  inks,
  type Look,
  lookOf,
  Outfit,
  type OutfitName,
  outfitNames,
  type Piece,
};
