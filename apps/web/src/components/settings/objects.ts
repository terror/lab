import { CELL, type Piece } from '@/components/ui/outfit';
import type { SettingsSection } from '@/lib/data/settings';
import type { Sprite, Trimmings } from '@/scenes/trimmings';

export const COLUMNS = 36;

export const ROWS = 32;

type Season = Trimmings | undefined;

const bell = [
  '.........oo.........',
  '........oyyo........',
  '.......oyyyyo.......',
  '......oyyyyyyo......',
  '.....oyyyyyyyyo.....',
  '.....oywyyyyyyo.....',
  '....oyywyyyyyyao....',
  '....oyywyyyyyyao....',
  '....oyywyyyyyyao....',
  '....oyyyyyyyyyao....',
  '....oyyyyyyyyyao....',
  '...oyyyyyyyyyyaao...',
  '...oyyyyyyyyyyaao...',
  '..oyyyyyyyyyyyaaao..',
  '.oyyyyyyyyyyyyyaaao.',
  '.oooooooooooooooooo.',
];

const coat = [
  '...o...',
  '..111..',
  '.11111.',
  '111k111',
  '1111111',
  '111k111',
  '1.111.1',
  '1.1k1.1',
  '1.111.1',
  '..1k1..',
  '..111..',
  '.11111.',
  '.11111.',
  '.11.11.',
];

const command = [
  '.oo...oo.',
  'o..o.o..o',
  'o..o.o..o',
  '.ooooooo.',
  '...o.o...',
  '.ooooooo.',
  'o..o.o..o',
  'o..o.o..o',
  '.oo...oo.',
];

const crumpled = [
  '......222........',
  '..11.22222..33...',
  '.1111222223333...',
  '11111122233333311',
  '11111122223333111',
  '11111222223333111',
];

const flask = [
  '....oooooooooo....',
  '.....ohhhhhho.....',
  '.....ohhhhhho.....',
  '.....ohhhhhho.....',
  '.....ohhhhhho.....',
  '....ohhhhhhhho....',
  '...ohhhhhhhhhho...',
  '..o111111111111o..',
  '.o111w1111111111o.',
  '.o2222222222w222o.',
  'o2222222222222222o',
  'o3333w33333333333o',
  'o3333333333333333o',
  '.oooooooooooooooo.',
];

const key = [
  '..111..',
  '.11111.',
  '11...11',
  '11...11',
  '.11111.',
  '..111..',
  '...1...',
  '...1...',
  '...111.',
  '...1...',
  '...11..',
];

const person = [
  '..nnnnnnnn..',
  '..nnnnnnnn..',
  '..nyyyyyyn..',
  '..yykyykyy..',
  '..yyyyyyyy..',
  '..yykyykyy..',
  '..yyykkyyy..',
  '...yyyyyy...',
  '....yyyy....',
  '..ssssssss..',
  '.ssssssssss.',
  'ssssssssssss',
];

const pig = [
  '....oo...................',
  '...occo..ooooooooo.......',
  '...occcooccccccccccoo....',
  '..occcccccckkkkkcccccoo..',
  '..occcccccccccccccccccoo.',
  '.occkccccccccccccccccccoo',
  'occccccccccccccccccccccoo',
  'orccccccccccccccccccccco.',
  'orccccccccccccccccccccco.',
  'occcccccccccccccccccccco.',
  '.ooccccccccccccccccccco..',
  '...occccccccccccccccco...',
  '....occcoooooooocccco....',
  '....occco......occco.....',
  '....ooooo......ooooo.....',
];

const plug = ['..o..', '.ooo.', 'ohhho', 'ohhho', 'ooooo', '.o.o.'];

function box(width: number, height: number, fill: string) {
  return [
    'o'.repeat(width),
    ...Array.from({ length: height - 2 }, () => `o${fill.repeat(width - 2)}o`),
    'o'.repeat(width),
  ];
}

function dyed(rows: string[], inks: string) {
  return rows.map((row) =>
    row.replaceAll(/[1-3]/g, (part) => inks[Number(part) - 1] ?? '.')
  );
}

function layers(inks: string, width: number, heights: number[]) {
  return heights.flatMap((height, index) =>
    Array.from({ length: height }, () =>
      (inks[index % inks.length] ?? '.').repeat(width)
    )
  );
}

function at(column: number, row: number, sprite: Sprite | string[]): Piece {
  return {
    ...(Array.isArray(sprite) ? { rows: sprite } : sprite),
    x: column * CELL,
    y: row * CELL,
  };
}

function centered(column: number, row: number, rows: string[]) {
  const width = rows[0]?.length ?? 0;

  return at(
    column - Math.floor(width / 2),
    row - Math.floor(rows.length / 2),
    rows
  );
}

function standing(column: number, row: number, sprite: Sprite) {
  const width = sprite.rows[0]?.length ?? 0;

  return at(column - Math.floor(width / 2), row - sprite.rows.length, sprite);
}

function hat(season: Season, column: number, row: number) {
  return season ? [standing(column, row, season.hat)] : [];
}

function companion(season: Season, column: number) {
  return season ? [standing(column, ROWS, season.ground)] : [];
}

function edge(season: Season, column: number, row: number, width: number) {
  if (!season) {
    return [];
  }

  const { rise, rows } = season.edge;

  return [
    at(
      column,
      row - rise,
      rows.map((line) => line.repeat(width).slice(0, width))
    ),
  ];
}

function air(season: Season, ...spots: [number, number][]) {
  return (season?.air ?? []).flatMap((sprite, index) => {
    const spot = spots[index];

    return spot ? [at(...spot, sprite)] : [];
  });
}

export const objects: Record<
  SettingsSection,
  (season: Season, empty: boolean) => Piece[]
> = {
  appearance: (season) => {
    const sky = season?.view.sky ?? 'v';
    const view = season?.view.rows ?? [];

    return [
      at(8, 8, box(26, 20, sky)),
      at(10, 26 - view.length, view),
      ...air(season, [13, 11], [28, 12], [23, 16]),
      at(8, 8, ['o'.repeat(26), 'o'.repeat(26)]),
      at(
        8,
        8,
        Array.from({ length: 20 }, () => 'oo')
      ),
      at(
        32,
        8,
        Array.from({ length: 20 }, () => 'oo')
      ),
      at(
        20,
        10,
        Array.from({ length: 16 }, () => 'oo')
      ),
      at(10, 17, ['o'.repeat(22)]),
      at(6, 26, ['o'.repeat(30), `o${'f'.repeat(28)}o`, 'o'.repeat(30)]),
      ...edge(season, 6, 26, 30),
      ...companion(season, 4),
    ];
  },
  computer: (season) => [
    at(19, 26, ['ommmmo', 'ommmmo']),
    at(14, 28, box(16, 3, 'f')),
    at(8, 8, box(28, 19, 'f')),
    at(11, 11, box(22, 12, 'v')),
    at(17, 14, { motion: 'blink', rows: ['oo......oo', 'oo......oo'] }),
    at(19, 18, ['o....o', '.oooo.']),
    at(31, 24, ['gg']),
    ...edge(season, 8, 8, 28),
    ...hat(season, 22, 9),
    ...companion(season, 4),
    ...air(season, [2, 4], [32, 2], [9, 1]),
  ],
  connectors: (season) => {
    const grown = season?.emblem ?? [
      '.yyy.',
      'yywyy',
      'yyyyy',
      '.yyy.',
      '.ooo.',
    ];

    return [
      ...[
        { column: 11, row: 6 },
        { column: 21, row: 3 },
        { column: 31, row: 8 },
      ].flatMap(({ column, row }, index) => [
        at(
          column,
          row + 3,
          Array.from({ length: 18 - row }, () => 'o')
        ),
        at(column - 2, 20, plug),
        {
          ...centered(column, row, grown),
          delay: -index,
          motion: 'bob' as const,
        },
      ]),
      at(6, 25, box(30, 7, 'f')),
      at(9, 28, ['ooooo.....ooooo.....ooooo']),
      at(33, 27, { motion: 'blink', rows: ['g'] }),
      ...edge(season, 6, 25, 30),
      ...companion(season, 3),
    ];
  },
  labs: (season) => [
    at(17, 26, [
      'oooooooooooooooo',
      'o..............o',
      'o..............o',
      'o..............o',
      'o..............o',
      'o..............o',
    ]),
    at(23, 27, {
      motion: 'blink',
      rows: ['.yy.', 'yaay', 'yaay', 'oooo', 'oooo'],
    }),
    at(16, 12, dyed(flask, season?.fill ?? 'csy')),
    at(20, 21, { motion: 'blink', rows: ['w'] }),
    at(27, 22, { delay: -1.5, motion: 'blink', rows: ['w'] }),
    ...(season
      ? [
          { ...centered(25, 6, season.emblem), motion: 'bob' as const },
          ...companion(season, 9),
        ]
      : [at(23, 7, { motion: 'bob', rows: ['.ss.', 's..s', 's..s', '.ss.'] })]),
    ...air(season, [12, 4], [31, 6], [9, 13]),
  ],
  memory: (season) => [
    at(6, 12, [
      '.oooooooooooo.',
      '.offffffffffo.',
      '.oooooooooooo.',
      '..ohhhhhhhho..',
      ...box(14, 16, 'h').slice(1),
    ]),
    at(7, 19, layers(season?.fill ?? 'scy', 12, [2, 3, 2, 1, 4])),
    at(22, 16, [
      '.oooooooooooo.',
      '.offffffffffo.',
      '.oooooooooooo.',
      '..ohhhhhhhho..',
      ...box(14, 12, 'h').slice(1),
    ]),
    ...(season
      ? [{ ...centered(29, 25, season.emblem), motion: 'bob' as const }]
      : [at(23, 24, layers('ysc', 12, [2, 2, 3]))]),
    ...edge(season, 23, 16, 12),
    ...hat(season, 13, 13),
    ...air(season, [30, 8], [3, 10], [22, 5]),
  ],
  notifications: (season) => [
    at(23, 27, {
      motion: 'sway',
      origin: 'top',
      rows: ['oaao', 'oaao', '.oo.'],
    }),
    at(15, 12, bell),
    ...hat(season, 25, 14),
    ...companion(season, 8),
    ...air(season, [12, 8], [32, 10], [8, 14]),
  ],
  profile: (season) => [
    at(13, 5, box(23, 27, 'n')),
    at(15, 7, box(19, 23, 'v')),
    at(19, 18, person),
    ...hat(season, 25, 19),
    ...companion(season, 6),
    ...air(season, [16, 8], [30, 8], [6, 12]),
  ],
  providers: (season) => [
    at(5, 9, box(31, 7, 'n')),
    at(8, 15, dyed(key, 'y')),
    at(17, 15, dyed(key, 'a')),
    at(26, 15, dyed(key, 'o')),
    ...[11, 20, 29].map((column) => at(column, 13, ['o', 'o', 'o', 'o'])),
    ...(season
      ? [
          {
            ...at(17, 26, season.emblem),
            motion: 'sway' as const,
            origin: 'top' as const,
          },
        ]
      : []),
    ...edge(season, 5, 9, 31),
    ...air(season, [4, 27], [31, 28], [12, 28]),
  ],
  shortcuts: (season) => [
    at(5, 9, box(15, 14, 'h')),
    at(6, 20, ['fffffffffffff', 'fffffffffffff']),
    centered(12, 14, command),
    at(21, 9, box(15, 14, 'h')),
    at(22, 20, ['fffffffffffff', 'fffffffffffff']),
    centered(
      28,
      14,
      season?.emblem ?? ['o..o', 'o.o.', 'oo..', 'o.o.', 'o..o']
    ),
    at(5, 24, box(31, 8, 'h')),
    at(6, 29, ['f'.repeat(29), 'f'.repeat(29)]),
    ...hat(season, 12, 10),
    ...edge(season, 21, 9, 15),
    ...air(season, [21, 3], [30, 2], [2, 6]),
  ],
  skills: (season) => [
    at(8, 8, ['.sss.', '.sss.', '.sss.']),
    at(13, 8, ['.yyy.', '.yyy.', '.yyy.']),
    at(4, 11, box(17, 21, 'h')),
    at(20, 11, box(16, 21, 'h')),
    at(7, 15, [
      'mmmmmmmmm',
      '.........',
      '.........',
      'mmmmmmmmmmm',
      '.........',
      '.........',
      'mmmmmmm',
      '.........',
      '.........',
      'mmmmmmmmmm',
      '.........',
      '.........',
      'mmmmm',
    ]),
    centered(
      28,
      18,
      season?.emblem ?? ['.ccc.', 'ccwcc', 'cwwwc', 'ccwcc', '.ccc.']
    ),
    at(23, 25, ['mmmmmmmmm', '.........', '.........', 'mmmmmm']),
    ...edge(season, 20, 11, 16),
    ...air(season, [24, 3], [31, 4], [2, 6]),
  ],
  trash: (season, empty) => [
    ...(empty ? [] : [at(16, 8, dyed(crumpled, season?.fill ?? 'wmw'))]),
    at(13, 14, ['o'.repeat(23), `o${'f'.repeat(21)}o`, 'o'.repeat(23)]),
    at(14, 17, [
      ...Array.from({ length: 6 }, () => 'offfmffffmffffmffffmo'),
      '.ommmmmmmmmmmmmmmmmo.',
      ...Array.from({ length: 6 }, () => '.offmffffmffffmffffo.'),
      '..ooooooooooooooooo..',
    ]),
    ...edge(season, 13, 14, 23),
    ...companion(season, 6),
    ...air(season, [10, 6], [32, 5], [4, 12]),
  ],
  usage: (season) => [
    at(20, 9, {
      motion: 'bob',
      rows: ['.yyyy.', 'yywwyy', 'ywyyyy', 'yyyyay', 'yyaayy', '.yyyy.'],
    }),
    at(11, 17, pig),
    ...hat(season, 16, 19),
    ...companion(season, 5),
    ...air(season, [30, 8], [5, 10], [33, 14]),
  ],
  workspace: (season) => [
    at(2, 13, box(34, 4, 'f')),
    at(3, 17, dyed(coat, 'g')),
    at(11, 17, dyed(coat, 'p')),
    at(19, 17, dyed(coat, 'a')),
    at(27, 17, dyed(coat, 'r')),
    ...edge(season, 2, 13, 34),
    ...hat(season, 29, 14),
    ...air(season, [4, 4], [18, 3], [12, 6]),
  ],
};
