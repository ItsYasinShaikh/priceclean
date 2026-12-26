import {
  EMPTY_MAPPING,
  FIELD_KEYS,
  type ColumnMapping,
  type FieldKey,
  type IssueCounts,
  type IssueKey,
  type NormalizedRow,
  type PricedRow,
  type PriceRules,
  type RowEdits,
} from '../types';
import { cleanPriceText, parsePositivePrice, applyPriceRules, formatMoney } from './pricing';
import { normalizeHeader, normalizeSku } from './text';

/** Aliases are ordered by priority — earlier aliases win when several columns match. */
const ALIASES: Record<FieldKey, string[]> = {
  sku: [
    'sku',
    'variant sku',
    'item code',
    'product code',
    'supplier code',
    'supplier sku',
    'sku code',
    'item no',
    'item number',
    'item #',
    'article no',
    'article number',
    'article code',
    'part no',
    'part number',
    'part code',
    'catalog no',
    'catalog number',
    'code',
    'ref',
    'ref no',
    'reference',
    'product id',
    'id',
  ],
  name: [
    'product name',
    'product title',
    'item name',
    'item title',
    'name',
    'title',
    'product',
    'item',
    'medicine name',
    'medicine',
    'product description',
    'item description',
    'description',
    'particulars',
    'particular',
    'details',
  ],
  price: [
    'purchase price',
    'trade price',
    'supplier price',
    'cost price',
    'wholesale price',
    'wholesale rate',
    'unit price',
    'unit cost',
    'net price',
    'price',
    'rate',
    'amount',
    'cost',
    'tp',
    'new price',
    'regular price',
    'variant price',
    'selling price',
    'retail price',
    'mrp',
    'quoted price',
  ],
  category: [
    'category',
    'categories',
    'product category',
    'product type',
    'type',
    'group',
    'segment',
    'department',
    'collection',
    'therapeutic class',
    'class',
  ],
  stock: [
    'stock',
    'stock qty',
    'stock quantity',
    'quantity',
    'qty',
    'inventory',
    'inventory qty',
    'inventory quantity',
    'variant inventory qty',
    'available stock',
    'available qty',
    'on hand',
    'units',
    'pack qty',
  ],
  barcode: [
    'barcode',
    'bar code',
    'ean',
    'ean 13',
    'ean13',
    'upc',
    'upc a',
    'gtin',
    'gtin 13',
    'gtin 14',
  ],
  description: [
    'description',
    'product description',
    'item description',
    'details',
    'long description',
    'notes',
    'body html',
    'body',
    'composition',
    'ingredients',
    'pack size',
    'packing',
  ],
};

const ISSUE_ORDER: IssueKey[] = ['missing-name', 'missing-sku', 'duplicate-sku', 'bad-price'];

function scoreAlias(field: FieldKey, header: string): number {
  if (!header) return 0;
  const aliases = ALIASES[field];
  const exact = aliases.indexOf(header);
  if (exact >= 0) return 100 - exact;

  const has = (...parts: string[]) => parts.some((part) => header.includes(part));
  const isOldPrice = /^(old|previous|prev|last|before)\b/.test(header);

  switch (field) {
    case 'sku':
      if (has('barcode', 'qr code')) return 0;
      if (has('sku')) return 65;
      if (has('code') || has('item no') || has('part no')) return 45;
      return 0;
    case 'name': {
      if (has('price', 'cost', 'qty', 'stock', 'category', 'barcode', 'sku')) return 0;
      if (has('product', 'item', 'name', 'title', 'medicine')) return 45;
      if (has('description')) return 25;
      return 0;
    }
    case 'price':
      if (isOldPrice) return 0;
      if (has('price', 'cost', 'rate', 'amount')) return 50;
      return 0;
    case 'category':
      if (has('category', 'type', 'segment', 'group')) return 35;
      return 0;
    case 'stock':
      if (has('stock', 'qty', 'quantity', 'inventory', 'on hand')) return 40;
      return 0;
    case 'barcode':
      if (has('barcode', 'bar code', 'ean', 'upc', 'gtin')) return 55;
      return 0;
    case 'description':
      if (has('description', 'details', 'notes')) return 50;
      return 0;
    default:
      return 0;
  }
}

/** Deterministically map a header row to target fields using alias tables. */
export function autoDetectMapping(headerRow: string[]): ColumnMapping {
  const normalized = headerRow.map((cell) => normalizeHeader(cell));
  const used = new Set<number>();
  const mapping: ColumnMapping = { ...EMPTY_MAPPING };

  for (const field of FIELD_KEYS) {
    let bestIndex: number | null = null;
    let bestScore = 0;
    normalized.forEach((header, index) => {
      if (used.has(index) || !header) return;
      if (field === 'name' && normalized[index] === '') return;
      const score = scoreAlias(field, header);
      if (score > bestScore) {
        bestScore = score;
        bestIndex = index;
      }
    });
    if (bestIndex !== null) {
      mapping[field] = bestIndex;
      used.add(bestIndex);
    }
  }
  return mapping;
}

const FIELD_WEIGHT: Record<FieldKey, number> = {
  sku: 2,
  name: 3,
  price: 3,
  category: 1,
  stock: 1,
  barcode: 1,
  description: 0.5,
};

/** Score how much a row looks like a column header row. */
export function scoreHeaderCandidate(row: string[]): number {
  // A header names several columns. One long sentence ("Revised Wholesale Trade Price List…")
  // can contain a keyword like "price" without being a header, so single-cell rows never qualify.
  const filledCells = (row ?? []).filter((cell) => String(cell ?? '').trim() !== '').length;
  if (filledCells < 2) return 0;
  const mapping = autoDetectMapping(row);
  let score = 0;
  for (const field of FIELD_KEYS) {
    if (mapping[field] !== null) score += FIELD_WEIGHT[field];
  }
  if (mapping.name !== null && mapping.price !== null) score += 5;
  return score;
}

/** Find the most likely header row among the first rows of a sheet. */
export function detectHeaderRow(rows: string[][]): number {
  let bestIndex = 0;
  let bestScore = 0;
  const limit = Math.min(rows.length, 30);
  for (let i = 0; i < limit; i += 1) {
    const score = scoreHeaderCandidate(rows[i] ?? []);
    if (score > bestScore) {
      bestScore = score;
      bestIndex = i;
    }
  }
  return bestIndex;
}

export function headerLooksLikeData(headerRow: string[]): boolean {
  const mapping = autoDetectMapping(headerRow);
  return mapping.name === null || mapping.price === null;
}

export function isBlankRow(cells: string[] | undefined): boolean {
  return !cells || cells.every((cell) => String(cell ?? '').trim() === '');
}

const SUBTOTAL_PATTERNS: RegExp[] = [
  // Label may carry a qualifier: "Subtotal (Section A — Analgesics)", "Subtotal - carried forward".
  /^sub\s*-?\s*total\b/,
  /^(grand\s+total|g\.?\s*total|net\s+total|invoice\s+total|bill\s+total)\b/,
  /^total\s+(amount|qty|quantity|units|items|invoice|bill|payable|value|cost|price|pcs)\b/,
  /^(amount|invoice|bill)\s+total\b/,
  /^total\s*[:(]/,
];

/** Detect subtotal / total lines without catching products such as “Total Care Shampoo”. */
export function isSubtotalRow(cells: string[] | undefined): boolean {
  if (!cells) return false;
  const nonEmpty = cells.map((c) => String(c ?? '').trim()).filter(Boolean);
  if (nonEmpty.length === 0) return false;
  const candidates = nonEmpty.slice(0, 2).map((cell) =>
    cell
      .toLowerCase()
      .replace(/[\s:：\-–—]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim(),
  );
  if (candidates.some((cell) => cell === 'total' || cell === 'sub-total' || cell === 'sub total')) {
    return true;
  }
  return candidates.some((cell) => SUBTOTAL_PATTERNS.some((pattern) => pattern.test(cell)));
}

const SECTION_PATTERNS: RegExp[] = [
  /^[-–—=_*~]{3,}\s*section\b/,
  /^section\s+[a-z0-9]+\b.*[:\-–—]/,
];

/** Section divider lines ("---SECTION A: ANALGESICS ---") are headings, never products. */
export function isSectionRow(cells: string[] | undefined): boolean {
  if (!cells) return false;
  const nonEmpty = cells.map((c) => String(c ?? '').trim()).filter(Boolean);
  if (nonEmpty.length === 0 || nonEmpty.length > 3) return false;
  const first = nonEmpty[0].toLowerCase().replace(/\s+/g, ' ').trim();
  return SECTION_PATTERNS.some((pattern) => pattern.test(first));
}

export function isSkippableRow(cells: string[] | undefined): 'blank' | 'subtotal' | 'section' | null {
  if (isBlankRow(cells)) return 'blank';
  if (isSubtotalRow(cells)) return 'subtotal';
  if (isSectionRow(cells)) return 'section';
  return null;
}

export interface SkippedRow {
  rowIndex: number;
  sourceRowNumber: number;
  cells: string[];
  reason: 'blank' | 'subtotal' | 'section';
}

export interface NormalizedResult {
  rows: NormalizedRow[];
  skipped: SkippedRow[];
}

/** Supplier footnote markers such as "(50s, Box)*" annotate a row; they are not part of its text. */
function stripTrailingFootnotes(value: string): string {
  return value.replace(/\s*[*†‡§¶]+\s*$/g, '').trim();
}

function cellValue(
  cells: string[],
  columnIndex: number | null,
  edited: string | undefined,
): string {
  if (edited !== undefined) return edited.trim();
  if (columnIndex === null) return '';
  return stripTrailingFootnotes(String(cells[columnIndex] ?? '').trim());
}

/**
 * Turn a raw sheet into clean mapped rows. Applies field edits and flags row-level issues.
 * Skipped rows are returned separately so they can be inspected.
 */
export function buildNormalizedRows(
  sourceRows: string[][],
  headerRowIndex: number,
  mapping: ColumnMapping,
  autoSkip: boolean,
  edits: RowEdits,
): NormalizedResult {
  const rows: NormalizedRow[] = [];
  const skipped: SkippedRow[] = [];
  const start = Math.min(Math.max(headerRowIndex + 1, 1), Math.max(sourceRows.length, 1));

  for (let r = start; r < sourceRows.length; r += 1) {
    const cells = sourceRows[r] ?? [];
    if (autoSkip) {
      const reason = isSkippableRow(cells);
      if (reason) {
        skipped.push({ rowIndex: r, sourceRowNumber: r + 1, cells, reason });
        continue;
      }
    }

    const id = `row-${r}`;
    const edit = edits[id] ?? {};
    const values = {} as Record<FieldKey, string>;
    for (const field of FIELD_KEYS) {
      values[field] = cellValue(cells, mapping[field], edit[field]);
    }

    const rawPrice = edit.price !== undefined ? edit.price.trim() : mapping.price !== null ? String(cells[mapping.price] ?? '').trim() : '';
    const basePrice = parsePositivePrice(rawPrice);
    const cleanedPrice = cleanPriceText(rawPrice);
    const issues: IssueKey[] = [];
    if (!values.name) issues.push('missing-name');
    if (!normalizeSku(values.sku)) issues.push('missing-sku');
    if (basePrice === null) issues.push('bad-price');

    rows.push({
      id,
      sourceRowNumber: r + 1,
      sku: values.sku,
      name: values.name,
      category: values.category,
      stock: values.stock,
      barcode: values.barcode,
      description: values.description,
      rawPrice,
      cleanedPrice,
      basePrice,
      issues,
    });
  }

  // Duplicate SKUs: every row sharing a non-empty normalized SKU is flagged.
  const skuCounts = new Map<string, number>();
  for (const row of rows) {
    const key = normalizeSku(row.sku);
    if (key) skuCounts.set(key, (skuCounts.get(key) ?? 0) + 1);
  }
  for (const row of rows) {
    const key = normalizeSku(row.sku);
    if (key && (skuCounts.get(key) ?? 0) > 1) row.issues.push('duplicate-sku');
  }
  for (const row of rows) {
    row.issues = ISSUE_ORDER.filter((issue) => row.issues.includes(issue));
  }

  return { rows, skipped };
}

/**
 * Combine bulk pricing rules with manual per-row price overrides.
 * A valid manual New Price can rescue a row whose supplier price was non-numeric
 * or whose rule result became non-positive — the source issue stays visible as a flag.
 */
export function applyPricing(rows: NormalizedRow[], rules: PriceRules, edits: RowEdits): PricedRow[] {
  return rows.map((row) => {
    const edit = edits[row.id] ?? {};
    const manualRaw = edit.newPrice;
    const manualText = manualRaw !== undefined ? manualRaw.trim() : '';
    let computedPrice: number | null = null;
    let finalPrice: number | null = null;
    let hasManualPrice = false;
    const issues = [...row.issues];

    if (row.basePrice !== null) {
      const computed = applyPriceRules(row.basePrice, rules);
      computedPrice = computed > 0 ? computed : null;
    }

    if (manualText !== '') {
      hasManualPrice = true;
      const manual = parsePositivePrice(manualText);
      if (manual === null) {
        finalPrice = null;
        if (!issues.includes('bad-price')) issues.push('bad-price');
      } else {
        finalPrice = manual;
      }
    } else if (computedPrice !== null) {
      finalPrice = computedPrice;
    } else if (!issues.includes('bad-price')) {
      // Base price existed, but the bulk rules pushed it to zero or below.
      issues.push('bad-price');
    }

    return {
      ...row,
      issues: ISSUE_ORDER.filter((issue) => issues.includes(issue)),
      computedPrice,
      finalPrice,
      finalPriceText: finalPrice !== null ? formatMoney(finalPrice) : '',
      hasManualPrice,
    };
  });
}

export function emptyIssueCounts(): IssueCounts {
  return { 'missing-name': 0, 'missing-sku': 0, 'duplicate-sku': 0, 'bad-price': 0 };
}

/** Count flagged rows per issue (a row can contribute to several issues). */
export function countIssueRows(rows: { issues: IssueKey[] }[]): IssueCounts {
  const counts = emptyIssueCounts();
  for (const row of rows) {
    for (const issue of row.issues) counts[issue] += 1;
  }
  return counts;
}

export function countFlaggedRows(rows: { issues: IssueKey[] }[]): number {
  return rows.reduce((total, row) => total + (row.issues.length > 0 ? 1 : 0), 0);
}

export function isRowExportable(row: PricedRow): boolean {
  return Boolean(row.name) && row.finalPrice !== null && row.finalPrice > 0 && !row.issues.includes('missing-name');
}

export const ISSUE_LABELS: Record<IssueKey, string> = {
  'missing-name': 'Missing name',
  'missing-sku': 'Missing SKU',
  'duplicate-sku': 'Duplicate SKU',
  'bad-price': 'Bad price',
};

/** Map raw cells to their data-row IDs (used by tests and inline editing helpers). */
export function rowIdForIndex(index: number): string {
  return `row-${index}`;
}
