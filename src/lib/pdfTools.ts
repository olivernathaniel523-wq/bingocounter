import { jsPDF } from 'jspdf';
import { BingoCard } from '../types/bingo.ts';
import { BINGO_COLUMNS, COLUMN_RANGES, validateBingoGrid } from './bingoEngine.ts';

export interface PdfExportOptions {
  sessionName: string;
  cardsPerPage: 1 | 2 | 4;
  accentColor?: 'emerald' | 'crimson' | 'charcoal';
  onProgress?: (percent: number) => void;
}

const ACCENT_RGB: Record<'emerald' | 'crimson' | 'charcoal', [number, number, number]> = {
  emerald: [6, 95, 70],
  crimson: [185, 28, 28],
  charcoal: [23, 23, 23],
};

function drawSingleBingoCard(
  doc: jsPDF,
  card: BingoCard,
  x: number,
  y: number,
  width: number,
  height: number,
  sessionName: string,
  accent: [number, number, number],
) {
  const pad = 6;
  // Outer border
  doc.setDrawColor(212, 212, 208);
  doc.setLineWidth(0.35);
  doc.roundedRect(x, y, width, height, 2.5, 2.5, 'S');

  // Card header text
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(23, 23, 23);
  doc.text(card.id, x + pad, y + 7);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 100, 100);
  doc.text(card.label || sessionName, x + width - pad, y + 7, { align: 'right' });

  const gridTop = y + 10;
  const gridWidth = width - pad * 2;
  const gridHeight = height - 16;
  const headerH = Math.min(10, gridHeight / 6);
  const cellW = gridWidth / 5;
  const cellH = (gridHeight - headerH) / 5;

  // B I N G O Header row
  doc.setFillColor(accent[0], accent[1], accent[2]);
  doc.rect(x + pad, gridTop, gridWidth, headerH, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(cellH > 12 ? 14 : 10);
  doc.setTextColor(255, 255, 255);
  for (let c = 0; c < 5; c++) {
    doc.text(
      BINGO_COLUMNS[c],
      x + pad + c * cellW + cellW / 2,
      gridTop + headerH / 2 + (cellH > 12 ? 2 : 1.4),
      { align: 'center' },
    );
  }

  // 5x5 cells
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      const cx = x + pad + c * cellW;
      const cy = gridTop + headerH + r * cellH;
      const val = card.grid[r][c];
      const isFree = r === 2 && c === 2 && val === 0;

      if (isFree) {
        doc.setFillColor(244, 244, 241);
        doc.rect(cx, cy, cellW, cellH, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(cellH > 12 ? 9 : 7);
        doc.setTextColor(accent[0], accent[1], accent[2]);
        doc.text('FREE', cx + cellW / 2, cy + cellH / 2 + 1.2, { align: 'center' });
      } else {
        doc.setDrawColor(212, 212, 208);
        doc.rect(cx, cy, cellW, cellH, 'S');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(cellH > 14 ? 14 : cellH > 10 ? 11 : 8.5);
        doc.setTextColor(23, 23, 23);
        doc.text(String(val), cx + cellW / 2, cy + cellH / 2 + (cellH > 12 ? 1.8 : 1.2), {
          align: 'center',
        });
      }
    }
  }

  // Compact footer with machine-readable row signature for clean re-import
  const flatStr = card.grid.flat().join(',');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.5);
  doc.setTextColor(145, 145, 140);
  doc.text(`${sessionName} · [${flatStr}]`, x + pad, y + height - 2.2);
}

export async function exportCardsToPdf(
  cards: BingoCard[],
  options: PdfExportOptions,
): Promise<void> {
  if (cards.length === 0) return;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 10;
  const accent = ACCENT_RGB[options.accentColor ?? 'emerald'];

  // Embed structured payload for small-to-medium batches in PDF metadata
  if (cards.length <= 250) {
    const compact = cards.map((c) => ({
      i: c.id,
      l: c.label,
      g: c.grid.flat(),
    }));
    doc.setProperties({
      title: `${options.sessionName} - Bingo Cards`,
      subject: `GHBINGO_V1:${JSON.stringify(compact)}`,
      creator: 'Grand Hall Bingo',
    });
  } else {
    doc.setProperties({
      title: `${options.sessionName} - Bingo Cards (${cards.length})`,
      creator: 'Grand Hall Bingo',
    });
  }

  const perPage = options.cardsPerPage;

  for (let idx = 0; idx < cards.length; idx++) {
    const slot = idx % perPage;
    if (idx > 0 && slot === 0) {
      doc.addPage();
    }

    if (perPage === 1) {
      const w = pageW - margin * 2;
      const h = Math.min(pageH - margin * 2, 185);
      drawSingleBingoCard(doc, cards[idx], margin, margin + 10, w, h, options.sessionName, accent);
    } else if (perPage === 2) {
      const gap = 8;
      const w = pageW - margin * 2;
      const h = (pageH - margin * 2 - gap) / 2;
      const y = margin + slot * (h + gap);
      drawSingleBingoCard(doc, cards[idx], margin, y, w, h, options.sessionName, accent);
    } else {
      const gap = 6;
      const w = (pageW - margin * 2 - gap) / 2;
      const h = (pageH - margin * 2 - gap) / 2;
      const col = slot % 2;
      const row = Math.floor(slot / 2);
      const x = margin + col * (w + gap);
      const y = margin + row * (h + gap);
      drawSingleBingoCard(doc, cards[idx], x, y, w, h, options.sessionName, accent);
    }

    if (options.onProgress && (idx % 40 === 0 || idx === cards.length - 1)) {
      options.onProgress(Math.round(((idx + 1) / cards.length) * 100));
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  const safeName = options.sessionName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  doc.save(`${safeName || 'bingo'}-cards-${cards.length}.pdf`);
}

function tryParseFlatGrid(nums: number[]): number[][] | null {
  if (nums.length !== 25) return null;
  const grid: number[][] = [];
  for (let r = 0; r < 5; r++) {
    grid.push(nums.slice(r * 5, r * 5 + 5));
  }
  return validateBingoGrid(grid) === null ? grid : null;
}

/**
 * Parses Bingo cards from an exported Grand Hall Bingo PDF, generic PDF text, JSON, or CSV.
 */
export async function parseImportedCardFile(file: File): Promise<BingoCard[]> {
  const ext = file.name.toLowerCase().split('.').pop() || '';
  const buffer = await file.arrayBuffer();

  if (ext === 'json') {
    const text = new TextDecoder().decode(buffer);
    const parsed = JSON.parse(text);
    const list = Array.isArray(parsed) ? parsed : parsed.cards ?? [];
    return list
      .map((item: Partial<BingoCard>, i: number) => ({
        id: item.id || `CARD-${101 + i}`,
        label: item.label || `Imported #${i + 1}`,
        grid: item.grid || [],
        pinned: false,
        createdAt: Date.now() + i,
      }))
      .filter((c: BingoCard) => validateBingoGrid(c.grid) === null);
  }

  const latin = new TextDecoder('latin1').decode(buffer);

  // 1. Check for embedded GHBINGO_V1 metadata payload
  const metaMatch = /GHBINGO_V1:(\[[^\r\n]+\])/.exec(latin);
  if (metaMatch) {
    try {
      const cleaned = metaMatch[1].replace(/\\\(/g, '(').replace(/\\\)/g, ')');
      const items = JSON.parse(cleaned) as Array<{ i?: string; l?: string; g?: number[] }>;
      const cards: BingoCard[] = [];
      items.forEach((item, idx) => {
        if (Array.isArray(item.g)) {
          const grid = tryParseFlatGrid(item.g);
          if (grid) {
            cards.push({
              id: item.i || `CARD-${101 + idx}`,
              label: item.l || `Imported #${idx + 1}`,
              grid,
              pinned: false,
              createdAt: Date.now() + idx,
            });
          }
        }
      });
      if (cards.length > 0) return cards;
    } catch {
      // Fallback to bracket/text scanning below
    }
  }

  // 2. Scan for bracketed 25-number grid signatures printed in PDF footers: [n1,n2,...,n25]
  const cardsFromSignatures: BingoCard[] = [];
  const sigRegex = /(CARD-\d+)?[^[\]\r\n]*\[(\d{1,2}(?:,\s*\d{1,2}){24})\]/g;
  let match: RegExpExecArray | null;
  let seq = 101;
  while ((match = sigRegex.exec(latin)) !== null) {
    const nums = match[2].split(',').map((s) => parseInt(s.trim(), 10));
    const grid = tryParseFlatGrid(nums);
    if (grid) {
      cardsFromSignatures.push({
        id: match[1] || `CARD-${seq++}`,
        label: `PDF Card ${cardsFromSignatures.length + 1}`,
        grid,
        pinned: false,
        createdAt: Date.now() + cardsFromSignatures.length,
      });
    }
  }
  if (cardsFromSignatures.length > 0) {
    return cardsFromSignatures;
  }

  // 3. Parse CSV / plain text rows of 24 or 25 numbers
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
  const lines = utf8.split(/\r?\n/);
  const parsedCsv: BingoCard[] = [];
  for (const line of lines) {
    const nums = line
      .split(/[,\t;\s]+/)
      .map((s) => s.trim())
      .filter((s) => /^\d+$/.test(s))
      .map((s) => parseInt(s, 10));

    let candidate: number[] | null = null;
    if (nums.length === 25) {
      candidate = nums;
    } else if (nums.length === 24) {
      candidate = [...nums.slice(0, 12), 0, ...nums.slice(12)];
    }

    if (candidate) {
      const grid = tryParseFlatGrid(candidate);
      if (grid) {
        parsedCsv.push({
          id: `CARD-${101 + parsedCsv.length}`,
          label: `Imported #${parsedCsv.length + 1}`,
          grid,
          pinned: false,
          createdAt: Date.now() + parsedCsv.length,
        });
      }
    }
  }

  return parsedCsv;
}

export function parseGridFromText(rawText: string): number[][] | null {
  const tokens = rawText
    .trim()
    .split(/[\s,;|/\t\n]+/)
    .filter(Boolean);

  if (tokens.length === 25) {
    const nums = tokens.map((tok, idx) => {
      if (idx === 12 && /^(free|f|\*|0)$/i.test(tok)) return 0;
      return parseInt(tok, 10);
    });
    return tryParseFlatGrid(nums);
  }
  if (tokens.length === 24) {
    const nums = tokens.map((tok) => parseInt(tok, 10));
    const withFree = [...nums.slice(0, 12), 0, ...nums.slice(12)];
    return tryParseFlatGrid(withFree);
  }
  return null;
}

export function getColumnBoundsHint(colIdx: number): string {
  const [min, max] = COLUMN_RANGES[colIdx];
  return `${BINGO_COLUMNS[colIdx]} (${min}–${max})`;
}
