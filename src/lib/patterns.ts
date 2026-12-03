import type { PatternDefinition } from '../types/bingo.ts';

function parseMask(rows: string[]): boolean[][] {
  return rows.map((row) =>
    row
      .trim()
      .split('')
      .slice(0, 5)
      .map((ch) => ch === '#'),
  );
}

export function createEmptyMask(): boolean[][] {
  return Array.from({ length: 5 }, () => Array(5).fill(false));
}

export function createDefaultCustomMask(): boolean[][] {
  return parseMask([
    '..#..',
    '..#..',
    '#####',
    '..#..',
    '..#..',
  ]);
}

// Generate the 12 Standard Line masks (5 rows + 5 cols + 2 main diagonals)
function buildStandardLineMasks(): boolean[][][] {
  const masks: boolean[][][] = [];
  for (let r = 0; r < 5; r++) {
    const m = createEmptyMask();
    for (let c = 0; c < 5; c++) m[r][c] = true;
    masks.push(m);
  }
  for (let c = 0; c < 5; c++) {
    const m = createEmptyMask();
    for (let r = 0; r < 5; r++) m[r][c] = true;
    masks.push(m);
  }
  const d1 = createEmptyMask();
  const d2 = createEmptyMask();
  for (let i = 0; i < 5; i++) {
    d1[i][i] = true;
    d2[i][4 - i] = true;
  }
  masks.push(d1, d2);
  return masks;
}

// 4 corner 2x2 Postage Stamp masks
function buildPostageStampMasks(): boolean[][][] {
  const corners = [
    [0, 0],
    [0, 3],
    [3, 0],
    [3, 3],
  ];
  return corners.map(([sr, sc]) => {
    const m = createEmptyMask();
    m[sr][sc] = true;
    m[sr][sc + 1] = true;
    m[sr + 1][sc] = true;
    m[sr + 1][sc + 1] = true;
    return m;
  });
}

// All 16 2x2 Block of Four masks
function buildBlockOfFourMasks(): boolean[][][] {
  const masks: boolean[][][] = [];
  for (let r = 0; r <= 3; r++) {
    for (let c = 0; c <= 3; c++) {
      const m = createEmptyMask();
      m[r][c] = true;
      m[r][c + 1] = true;
      m[r + 1][c] = true;
      m[r + 1][c + 1] = true;
      masks.push(m);
    }
  }
  return masks;
}

const CLASSIC_PATTERNS: PatternDefinition[] = [
  {
    id: 'standard-line',
    name: 'Standard Line',
    category: 'classic',
    description: 'Any complete row, column, or main diagonal of 5 squares.',
    previewMask: parseMask([
      '.....',
      '.....',
      '#####',
      '.....',
      '.....',
    ]),
    masks: buildStandardLineMasks(),
  },
  {
    id: 'four-corners',
    name: 'Four Corners',
    category: 'classic',
    description: 'All four outer corner squares on the card.',
    previewMask: parseMask([
      '#...#',
      '.....',
      '.....',
      '.....',
      '#...#',
    ]),
    masks: [
      parseMask([
        '#...#',
        '.....',
        '.....',
        '.....',
        '#...#',
      ]),
    ],
  },
  {
    id: 'plus-sign',
    name: 'Plus Sign',
    category: 'classic',
    description: 'Complete middle row and middle N column intersecting at center.',
    previewMask: parseMask([
      '..#..',
      '..#..',
      '#####',
      '..#..',
      '..#..',
    ]),
    masks: [
      parseMask([
        '..#..',
        '..#..',
        '#####',
        '..#..',
        '..#..',
      ]),
    ],
  },
  {
    id: 'outer-frame',
    name: 'Outer Frame',
    category: 'classic',
    description: 'All 16 border squares around the perimeter of the card.',
    previewMask: parseMask([
      '#####',
      '#...#',
      '#...#',
      '#...#',
      '#####',
    ]),
    masks: [
      parseMask([
        '#####',
        '#...#',
        '#...#',
        '#...#',
        '#####',
      ]),
    ],
  },
  {
    id: 'diamond',
    name: 'Diamond',
    category: 'classic',
    description: 'Eight-square diamond ring centered around the middle square.',
    previewMask: parseMask([
      '..#..',
      '.#.#.',
      '#...#',
      '.#.#.',
      '..#..',
    ]),
    masks: [
      parseMask([
        '..#..',
        '.#.#.',
        '#...#',
        '.#.#.',
        '..#..',
      ]),
    ],
  },
  {
    id: 'blackout',
    name: 'Blackout',
    category: 'classic',
    description: 'Coverall — every single square on the entire 5x5 card.',
    previewMask: parseMask([
      '#####',
      '#####',
      '#####',
      '#####',
      '#####',
    ]),
    masks: [
      parseMask([
        '#####',
        '#####',
        '#####',
        '#####',
        '#####',
      ]),
    ],
  },
  {
    id: 'postage-stamp',
    name: 'Postage Stamp',
    category: 'classic',
    description: 'Any 2x2 square block anchored in one of the four corners.',
    previewMask: parseMask([
      '...##',
      '...##',
      '.....',
      '.....',
      '.....',
    ]),
    masks: buildPostageStampMasks(),
  },
  {
    id: 'inner-square',
    name: 'Inner Square',
    category: 'classic',
    description: 'The 3x3 inner box surrounding the center square.',
    previewMask: parseMask([
      '.....',
      '.###.',
      '.###.',
      '.###.',
      '.....',
    ]),
    masks: [
      parseMask([
        '.....',
        '.###.',
        '.###.',
        '.###.',
        '.....',
      ]),
    ],
  },
  {
    id: 'block-of-four',
    name: 'Block of Four',
    category: 'classic',
    description: 'Any adjacent 2x2 block of four squares anywhere on the card.',
    previewMask: parseMask([
      '.##..',
      '.##..',
      '.....',
      '.....',
      '.....',
    ]),
    masks: buildBlockOfFourMasks(),
  },
  {
    id: 'custom-grid',
    name: 'Custom Grid',
    category: 'classic',
    description: 'Click squares on the 5x5 editor grid to define a custom winning shape.',
    previewMask: createDefaultCustomMask(),
    masks: [createDefaultCustomMask()],
  },
];

const LETTER_GRIDS: Record<string, string[]> = {
  A: ['.###.', '#...#', '#####', '#...#', '#...#'],
  B: ['####.', '#...#', '####.', '#...#', '####.'],
  C: ['.####', '#....', '#....', '#....', '.####'],
  D: ['####.', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '####.', '#....', '#####'],
  F: ['#####', '#....', '####.', '#....', '#....'],
  G: ['.####', '#....', '#..##', '#...#', '.####'],
  H: ['#...#', '#...#', '#####', '#...#', '#...#'],
  I: ['#####', '..#..', '..#..', '..#..', '#####'],
  J: ['..###', '...#.', '...#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '###..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '####.', '#....', '#....'],
  Q: ['.###.', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '####.', '#..#.', '#...#'],
  S: ['.####', '#....', '.###.', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#.#.#', '##.##', '#...#'],
  X: ['#...#', '.#.#.', '..#..', '.#.#.', '#...#'],
  Y: ['#...#', '.#.#.', '..#..', '..#..', '..#..'],
  Z: ['#####', '...#.', '..#..', '.#...', '#####'],
};

const LETTER_PATTERNS: PatternDefinition[] = Object.entries(LETTER_GRIDS).map(
  ([letter, rows]) => {
    const mask = parseMask(rows);
    return {
      id: `letter-${letter.toLowerCase()}`,
      name: `Letter ${letter}`,
      category: 'letters',
      description: `Complete the block letter "${letter}" shape on the 5x5 card.`,
      previewMask: mask,
      masks: [mask],
    };
  },
);

const NUMBER_GRIDS: Record<string, string[]> = {
  '1': ['..#..', '.##..', '..#..', '..#..', '.###.'],
  '2': ['.###.', '#...#', '..##.', '.#...', '#####'],
  '3': ['####.', '....#', '.###.', '....#', '####.'],
  '4': ['#...#', '#...#', '#####', '....#', '....#'],
  '5': ['#####', '#....', '####.', '....#', '####.'],
  '6': ['.####', '#....', '####.', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '.#...'],
  '8': ['.###.', '#...#', '.###.', '#...#', '.###.'],
  '9': ['.###.', '#...#', '.####', '....#', '####.'],
  '0': ['.###.', '#..##', '#.#.#', '##..#', '.###.'],
};

const NUMBER_PATTERNS: PatternDefinition[] = Object.entries(NUMBER_GRIDS).map(
  ([digit, rows]) => {
    const mask = parseMask(rows);
    return {
      id: `number-${digit}`,
      name: `Number ${digit}`,
      category: 'numbers',
      description: `Complete the digit "${digit}" shape on the 5x5 card.`,
      previewMask: mask,
      masks: [mask],
    };
  },
);

export const ALL_PATTERNS: PatternDefinition[] = [
  ...CLASSIC_PATTERNS,
  ...LETTER_PATTERNS,
  ...NUMBER_PATTERNS,
];

export function getPatternById(
  patternId: string,
  customMask?: boolean[][],
): PatternDefinition {
  const found = ALL_PATTERNS.find((p) => p.id === patternId) ?? CLASSIC_PATTERNS[0];
  if (found.id === 'custom-grid' && customMask) {
    const hasAny = customMask.some((row) => row.some(Boolean));
    const safeMask = hasAny ? customMask : createDefaultCustomMask();
    return {
      ...found,
      previewMask: safeMask,
      masks: [safeMask],
    };
  }
  return found;
}
