import type {
  BingoCard,
  CardEvaluation,
  CardProximityStatus,
} from '../types/bingo.ts';
import { getPatternById } from './patterns.ts';

export const BINGO_COLUMNS = ['B', 'I', 'N', 'G', 'O'] as const;

export const COLUMN_RANGES: Record<number, [number, number]> = {
  0: [1, 15],
  1: [16, 30],
  2: [31, 45],
  3: [46, 60],
  4: [61, 75],
};

export function formatBallLabel(num: number): string {
  if (num >= 1 && num <= 15) return `B-${num}`;
  if (num >= 16 && num <= 30) return `I-${num}`;
  if (num >= 31 && num <= 45) return `N-${num}`;
  if (num >= 46 && num <= 60) return `G-${num}`;
  if (num >= 61 && num <= 75) return `O-${num}`;
  return String(num);
}

export function getBallLetter(num: number): 'B' | 'I' | 'N' | 'G' | 'O' {
  if (num <= 15) return 'B';
  if (num <= 30) return 'I';
  if (num <= 45) return 'N';
  if (num <= 60) return 'G';
  return 'O';
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function generateValidBingoGrid(): number[][] {
  const cols: number[][] = [];
  for (let c = 0; c < 5; c++) {
    const [min, max] = COLUMN_RANGES[c];
    const pool: number[] = [];
    for (let n = min; n <= max; n++) pool.push(n);
    cols.push(shuffle(pool).slice(0, 5));
  }
  const grid: number[][] = Array.from({ length: 5 }, (_, r) =>
    Array.from({ length: 5 }, (__, c) => (r === 2 && c === 2 ? 0 : cols[c][r])),
  );
  return grid;
}

export function generateCardBatch(
  count: number,
  startingIndex = 101,
  prefix = 'CARD',
): BingoCard[] {
  const cards: BingoCard[] = [];
  const seenSignatures = new Set<string>();
  const now = Date.now();
  let index = startingIndex;

  while (cards.length < count) {
    const grid = generateValidBingoGrid();
    const signature = grid.flat().join(',');
    if (seenSignatures.has(signature)) continue;
    seenSignatures.add(signature);
    cards.push({
      id: `${prefix}-${index}`,
      label: `Seat ${index}`,
      grid,
      pinned: false,
      createdAt: now + cards.length,
    });
    index++;
  }
  return cards;
}

export function isCellMarked(
  grid: number[][],
  row: number,
  col: number,
  calledSet: Set<number>,
  centerFreeEnabled: boolean,
): boolean {
  const val = grid[row]?.[col];
  if (row === 2 && col === 2 && val === 0) {
    return centerFreeEnabled;
  }
  return val > 0 && calledSet.has(val);
}

export function evaluateCard(
  card: Pick<BingoCard, 'id' | 'grid'>,
  calledNumbers: number[],
  patternId: string,
  customMask: boolean[][],
  centerFreeEnabled: boolean,
): CardEvaluation {
  const calledSet = new Set(calledNumbers);
  const pattern = getPatternById(patternId, customMask);

  let totalMatched = 0;
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      if (isCellMarked(card.grid, r, c, calledSet, centerFreeEnabled)) {
        totalMatched++;
      }
    }
  }

  let bestRemaining = Infinity;
  let bestMatched = 0;
  let bestTotal = 0;
  let bestMask = pattern.masks[0];
  let bestNeeded: number[] = [];

  for (const mask of pattern.masks) {
    let required = 0;
    let matched = 0;
    const needed: number[] = [];

    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        if (!mask[r][c]) continue;
        required++;
        if (isCellMarked(card.grid, r, c, calledSet, centerFreeEnabled)) {
          matched++;
        } else {
          const val = card.grid[r][c];
          if (val > 0) needed.push(val);
        }
      }
    }

    const remaining = required - matched;
    if (
      remaining < bestRemaining ||
      (remaining === bestRemaining && matched > bestMatched)
    ) {
      bestRemaining = remaining;
      bestMatched = matched;
      bestTotal = required;
      bestMask = mask;
      bestNeeded = needed;
    }
  }

  if (bestRemaining === Infinity) {
    bestRemaining = 0;
  }

  let status: CardProximityStatus = 'active';
  if (bestRemaining === 0 && bestTotal > 0) {
    status = 'winner';
  } else if (bestRemaining === 1) {
    status = '1-away';
  } else if (bestRemaining <= 3) {
    status = '3-to-go';
  }

  return {
    cardId: card.id,
    isWinner: status === 'winner',
    remaining: bestRemaining,
    totalMatched,
    patternMatched: bestMatched,
    patternTotal: bestTotal,
    bestMask,
    neededNumbers: bestNeeded,
    status,
  };
}

export function validateBingoGrid(grid: number[][]): string | null {
  if (!Array.isArray(grid) || grid.length !== 5) {
    return 'Card must have 5 rows.';
  }
  const seen = new Set<number>();
  for (let r = 0; r < 5; r++) {
    if (!Array.isArray(grid[r]) || grid[r].length !== 5) {
      return `Row ${r + 1} must have 5 columns.`;
    }
    for (let c = 0; c < 5; c++) {
      const val = grid[r][c];
      if (r === 2 && c === 2 && val === 0) continue;
      const [min, max] = COLUMN_RANGES[c];
      if (!Number.isInteger(val) || val < min || val > max) {
        return `Column ${BINGO_COLUMNS[c]} row ${r + 1} must be between ${min} and ${max}.`;
      }
      if (seen.has(val)) {
        return `Duplicate number ${val} on card.`;
      }
      seen.add(val);
    }
  }
  return null;
}

export function nextCardId(cards: BingoCard[]): string {
  let maxNum = 100;
  for (const c of cards) {
    const match = /^CARD-(\d+)$/i.exec(c.id);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `CARD-${maxNum + 1}`;
}
