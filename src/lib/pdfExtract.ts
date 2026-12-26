import { detectHeaderRow } from './table';

/** A positioned text run collected from a PDF page (coordinates in PDF points, origin bottom-left). */
export interface PdfTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
}

export interface PdfPageInput {
  /** Page width in PDF points. */
  width: number;
  /** Page height in PDF points. */
  height: number;
  items: PdfTextItem[];
}

export interface PdfColumnRegion {
  x0: number;
  x1: number;
}

export interface PdfTableExtraction {
  /** Reconstructed rows, one cell per detected column. */
  rows: string[][];
  /** Horizontal regions detected as table columns (may be empty for single-column PDFs). */
  columns: PdfColumnRegion[];
}

interface Segment {
  x0: number;
  x1: number;
  text: string;
}

interface VisualLine {
  y: number;
  fontSize: number;
  segments: Segment[];
}

interface CellLine {
  y: number;
  cells: string[];
}

interface WorkingPage {
  width: number;
  height: number;
  lines: VisualLine[];
  cellLines: CellLine[];
}

interface CellRun {
  x0: number;
  x1: number;
  items: PdfTextItem[];
}

const BIN_WIDTH = 1;
const MIN_COLUMN_WIDTH = 2;
const COLUMN_COVERAGE_THRESHOLD = 0.2;
const CURRENCY_RE = /(?:rs\.?|pkr|inr|usd|gbp|eur|aed|sar|₨|₹|\$|£|€)/gi;
const GRAND_TOTAL_RE = /^(?:grand\s+total|g\.?\s*total|net\s+total|invoice\s+total|bill\s+total)\b/i;

function median(values: number[], fallback = 10): number {
  if (values.length === 0) return fallback;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function joinParts(parts: PdfTextItem[]): string {
  let out = '';
  let previous: PdfTextItem | null = null;
  for (const part of parts) {
    if (!part.str) continue;
    if (!previous) {
      out = part.str;
      previous = part;
      continue;
    }
    const gap = part.x - (previous.x + previous.width);
    const needsSpace =
      gap > Math.max(0.8, part.fontSize * 0.12) &&
      !/[\s\-/]$/.test(out) &&
      !/^[\s,.;:%)]/.test(part.str);
    out += (needsSpace ? ' ' : '') + part.str;
    previous = part;
  }
  return out.replace(/\s+/g, ' ').trim();
}

function segmentLine(items: PdfTextItem[]): Segment[] {
  const sorted = [...items].sort((a, b) => a.x - b.x);
  const fs = median(sorted.map((item) => item.fontSize));
  const gapLimit = Math.max(2.6, fs * 0.45);
  const runs: CellRun[] = [];
  let current: CellRun | null = null;

  for (const item of sorted) {
    const right = item.x + Math.max(item.width, item.fontSize * 0.3);
    if (!current) {
      current = { x0: item.x, x1: right, items: [item] };
      continue;
    }
    if (item.x - current.x1 > gapLimit) {
      runs.push(current);
      current = { x0: item.x, x1: right, items: [item] };
    } else {
      current.items.push(item);
      current.x1 = Math.max(current.x1, right);
    }
  }
  if (current) runs.push(current);

  return runs
    .map((run) => ({ x0: run.x0, x1: run.x1, text: joinParts(run.items) }))
    .filter((segment) => segment.text !== '');
}

function buildLines(items: PdfTextItem[]): VisualLine[] {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const groups: { y: number; items: PdfTextItem[] }[] = [];
  for (const item of sorted) {
    if (!item.str.trim()) continue;
    const last = groups[groups.length - 1];
    const tolerance = Math.max(2.2, item.fontSize * 0.28);
    if (last && Math.abs(last.y - item.y) <= tolerance) last.items.push(item);
    else groups.push({ y: item.y, items: [item] });
  }
  return groups
    .map((group) => ({
      y: group.y,
      fontSize: median(group.items.map((item) => item.fontSize)),
      segments: segmentLine(group.items),
    }))
    .filter((line) => line.segments.length > 0);
}

/**
 * Find vertical columns from horizontal coverage of lines that contain two or more separate
 * text segments. A bin is "column" when it is covered by at least 20% of multi-segment lines.
 */
function detectColumns(pages: WorkingPage[]): PdfColumnRegion[] {
  const width = Math.max(1, ...pages.map((page) => page.width));
  const bins = Math.max(1, Math.ceil(width / BIN_WIDTH));
  const coverage = new Float64Array(bins);
  let candidateLines = 0;

  for (const page of pages) {
    for (const line of page.lines) {
      if (line.segments.length < 2) continue;
      candidateLines += 1;
      const covered = new Uint8Array(bins);
      for (const segment of line.segments) {
        const from = Math.max(0, Math.floor(segment.x0 / BIN_WIDTH));
        const to = Math.min(bins - 1, Math.floor((segment.x1 - 0.01) / BIN_WIDTH));
        for (let bin = from; bin <= to; bin += 1) covered[bin] = 1;
      }
      for (let bin = 0; bin < bins; bin += 1) coverage[bin] += covered[bin];
    }
  }

  if (candidateLines === 0) return [];
  const threshold = Math.max(2, Math.ceil(candidateLines * COLUMN_COVERAGE_THRESHOLD));
  const active: boolean[] = Array.from({ length: bins }, (_, bin) => coverage[bin] >= threshold);

  // Close tiny jitter gaps (up to 2 pt) between columns before building regions.
  for (let bin = 1; bin < bins - 1; bin += 1) {
    if (active[bin]) continue;
    let left = bin - 1;
    while (left >= 0 && !active[left]) left -= 1;
    let right = bin + 1;
    while (right < bins && !active[right]) right += 1;
    if (left >= 0 && right < bins && right - left <= 3) active[bin] = true;
  }

  const regions: PdfColumnRegion[] = [];
  for (let bin = 0; bin < bins; bin += 1) {
    if (!active[bin]) continue;
    let end = bin;
    while (end + 1 < bins && active[end + 1]) end += 1;
    if (end - bin + 1 >= MIN_COLUMN_WIDTH) {
      regions.push({ x0: bin * BIN_WIDTH, x1: (end + 1) * BIN_WIDTH });
    }
    bin = end;
  }
  return regions;
}

/**
 * Assign every segment to the leftmost overlapping column (so wide text spanning columns starts
 * in the first column it touches), or to the nearest column when it overlaps none.
 */
function cellsForLine(segments: Segment[], regions: PdfColumnRegion[]): string[] {
  const buckets: Segment[][] = regions.map(() => []);
  for (const segment of segments) {
    let chosen = -1;
    for (let column = 0; column < regions.length; column += 1) {
      const overlap = Math.min(segment.x1, regions[column].x1) - Math.max(segment.x0, regions[column].x0);
      if (overlap > 0) {
        chosen = column;
        break;
      }
    }
    if (chosen === -1) {
      let best = Number.POSITIVE_INFINITY;
      const middle = (segment.x0 + segment.x1) / 2;
      regions.forEach((region, column) => {
        const distance = Math.abs((region.x0 + region.x1) / 2 - middle);
        if (distance < best) {
          best = distance;
          chosen = column;
        }
      });
    }
    if (chosen >= 0) buckets[chosen].push(segment);
  }
  return buckets.map((bucket) =>
    bucket
      .sort((a, b) => a.x0 - b.x0)
      .map((segment) => segment.text)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );
}

/** Normalised text signature used to recognise the same running header/footer on several pages. */
function lineSignature(cells: string[]): string {
  return cells
    .join(' | ')
    .toLowerCase()
    .replace(/\d+/g, '#')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Drop repeated running headers/footers that sit near the top or bottom of two or more pages. */
function removeRunningHeadersAndFooters(pages: WorkingPage[]): void {
  if (pages.length < 2) return;
  const pagesBySignature = new Map<string, number>();
  for (const page of pages) {
    const seen = new Set<string>();
    for (const line of page.cellLines) {
      const signature = lineSignature(line.cells);
      if (!signature || seen.has(signature)) continue;
      seen.add(signature);
      pagesBySignature.set(signature, (pagesBySignature.get(signature) ?? 0) + 1);
    }
  }
  for (const page of pages) {
    const topBand = page.height * 0.9;
    const bottomBand = page.height * 0.07;
    page.cellLines = page.cellLines.filter((line) => {
      if (line.y < topBand && line.y > bottomBand) return true;
      return (pagesBySignature.get(lineSignature(line.cells)) ?? 0) < 2;
    });
  }
}

/**
 * A cell counts as numeric when it is just an amount: optional currency, thousands separators,
 * trailing "/-", a footnote marker or a leading sign. Negative and zero values are numeric too —
 * rejecting them is the pricing layer's job.
 */
function numericLike(text: string): boolean {
  let value = String(text ?? '').trim();
  if (!value) return false;
  value = value
    .replace(CURRENCY_RE, '')
    .replace(/\/-+/g, '')
    .replace(/[,*\s]/g, '')
    .replace(/\u2212/g, '-')
    .trim();
  return /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value);
}

function mergeWrappedCell(previous: string, addition: string): string {
  if (!previous) return addition;
  if (!addition) return previous;
  // Wrapped digits (barcodes, stock, split amounts like "14,91" + "8") join without a space.
  if (/^\d+$/.test(previous) && /^\d+$/.test(addition)) return previous + addition;
  if (/^[\d,]+(?:\.\d+)?$/.test(previous) && /^\d+$/.test(addition)) return previous + addition;
  // A word broken at an existing hyphen resumes without adding a space ("Non-" + "Contact").
  if (/[^\s-]-$/.test(previous) && /^[A-Za-z0-9]/.test(addition)) return `${previous}${addition}`;
  return `${previous} ${addition}`.replace(/\s+/g, ' ').trim();
}

function truncateAfterGrandTotal(rows: string[][]): string[][] {
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    if (GRAND_TOTAL_RE.test(rows[index]?.[0] ?? '')) return rows.slice(0, index + 1);
  }
  return rows;
}

/**
 * Some supplier PDFs print the header over two lines (e.g. "Item Code" / "/SKU"). Detect the
 * header row, and if the very next row is a short, number-free continuation whose cells sit
 * under existing header columns, fold it into the header.
 */
function mergeHeaderContinuation(rows: string[][]): string[][] {
  if (rows.length < 2) return rows;
  const headerIndex = detectHeaderRow(rows);
  const continuation = rows[headerIndex + 1];
  if (!continuation) return rows;

  const positions: number[] = [];
  continuation.forEach((cell, index) => {
    if (String(cell ?? '').trim()) positions.push(index);
  });
  if (positions.length === 0 || positions.length > 2) return rows;
  // A lone line in the first column is a heading or note, not a second header line.
  if (positions.length === 1 && positions[0] === 0) return rows;

  const header = rows[headerIndex] ?? [];
  for (const position of positions) {
    const text = String(continuation[position] ?? '').trim();
    if (text.length > 40 || /\d/.test(text) || /^[-–—=_*]{2,}/.test(text)) return rows;
    if (!String(header[position] ?? '').trim()) return rows;
  }

  const width = Math.max(header.length, continuation.length);
  const merged: string[] = [];
  for (let column = 0; column < width; column += 1) {
    merged.push(mergeWrappedCell(String(header[column] ?? '').trim(), String(continuation[column] ?? '').trim()));
  }
  return [...rows.slice(0, headerIndex), merged, ...rows.slice(headerIndex + 2)];
}

/**
 * Rebuild a text table from positioned PDF text runs.
 *
 * Works across all pages at once so column boundaries are learned from the whole document:
 * 1. group text runs into visual lines and split each line into cell segments at wide gaps;
 * 2. learn columns from the horizontal coverage of multi-segment lines;
 * 3. drop running headers/footers repeated on multiple pages;
 * 4. merge wrapped continuation lines into the row above, then stop at a grand-total line.
 *
 * If no table columns can be found the text is returned one line per row (single column) so the
 * caller can still show the user what was extracted.
 */
export function extractPdfTable(pages: PdfPageInput[]): PdfTableExtraction {
  const working: WorkingPage[] = [];
  for (const page of pages) {
    const lines = buildLines(page.items);
    if (lines.length === 0) continue;
    working.push({ width: page.width, height: page.height, lines, cellLines: [] });
  }
  if (working.length === 0) return { rows: [], columns: [] };

  const regions = detectColumns(working);
  if (regions.length < 2) {
    const rows: string[][] = [];
    for (const page of working) {
      for (const line of page.lines) {
        const text = line.segments.map((segment) => segment.text).join(' ').replace(/\s+/g, ' ').trim();
        if (text) rows.push([text]);
      }
    }
    return { rows, columns: regions };
  }

  for (const page of working) {
    page.cellLines = [];
    for (const line of page.lines) {
      const cells = cellsForLine(line.segments, regions);
      if (cells.some((cell) => cell !== '')) page.cellLines.push({ y: line.y, cells });
    }
  }
  removeRunningHeadersAndFooters(working);

  const width = regions.length;
  const numericColumns = new Set<number>();
  for (let column = 0; column < width; column += 1) {
    let filled = 0;
    let numeric = 0;
    for (const page of working) {
      for (const line of page.cellLines) {
        const text = line.cells[column] ?? '';
        if (!text) continue;
        filled += 1;
        if (numericLike(text)) numeric += 1;
      }
    }
    if (filled >= 3 && numeric / filled >= 0.6) numericColumns.add(column);
  }
  // Numeric columns anchor real rows. The last column is usually a barcode that wraps onto its
  // own line, so ignore it unless it is the only numeric column (e.g. a Product | Price table).
  let anchors = [...numericColumns].filter((column) => column !== width - 1);
  if (anchors.length === 0) anchors = [...numericColumns];

  const rows: string[][] = [];
  for (const page of working) {
    for (const line of page.cellLines) {
      const cells = [...line.cells];
      const previous = rows[rows.length - 1];
      const first = (cells[0] ?? '').trim();
      let continuation = false;
      if (previous && !first) {
        const hasAnchorNumber = anchors.some((column) => numericLike(cells[column] ?? ''));
        const hasOtherText = cells.some(
          (text, column) => column !== 0 && text.trim() !== '' && !numericColumns.has(column),
        );
        // A line without a first-column value continues the row above unless it looks like a new
        // row that simply has no SKU: it carries both descriptive text and an anchored number.
        continuation = !(hasAnchorNumber && hasOtherText);
      }
      if (continuation) {
        for (let column = 0; column < width; column += 1) {
          if (cells[column]) previous[column] = mergeWrappedCell(previous[column] ?? '', cells[column]);
        }
      } else {
        rows.push(cells);
      }
    }
  }

  return { rows: mergeHeaderContinuation(truncateAfterGrandTotal(rows)), columns: regions };
}
