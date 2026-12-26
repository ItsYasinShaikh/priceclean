import { cleanPriceText, parsePrice } from './pricing';
import { isSubtotalRow, scoreHeaderCandidate } from './table';

export interface PasteParseResult {
  rows: string[][];
  itemCount: number;
  skippedLines: string[];
  mode: 'delimited' | 'lines';
  note: string;
}

const CURRENCY = String.raw`(?:rs\.?|pkr|inr|usd|gbp|eur|aed|sar|₨|₹|\$|£|€)`;
const NUM = String.raw`(?:\d{1,3}(?:,\d{2,3})+|\d+)(?:\.\d{1,2})?`;
const PRICE_TOKEN = String.raw`(?:${CURRENCY}\s*)?${NUM}(?:\s*(?:\/-|${CURRENCY}|only))*`;
const TRAILING_PRICE_RE = new RegExp(
  String.raw`^(.*?)(?:\s*(?:[-–—:=|@]|->|=>)\s*|\s+)(${PRICE_TOKEN})\s*$`,
  'i',
);
const TITLE_HINT_RE =
  /\b(price\s*list|wholesale\s+(?:price\s*)?list|supplier\s+list|quotation|quote\s+no|invoice|effective\s+date|valid\s+(?:from|until|till)|dated?|terms?\s*(?:&|and)\s*conditions|thank\s+you|delivery\s+charges?|payment\s+terms?)\b/i;

function stripEmphasis(input: string): string {
  return input
    .replace(/\*\*|__|~~|`/g, '')
    .replace(/^[*_]+|[*_]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripListMarker(line: string): string {
  let s = line.replace(/\u00a0/g, ' ').trim();
  // Bullets, emoji-free checkbox glyphs, and numbered lists like "1." or "2)".
  s = s.replace(/^(?:[-*•●▪◦·–—]+|\d+[.)])\s+/, '');
  s = s.replace(/^[*_~`]+|[*_~`]+$/g, '').trim();
  return s;
}

function cleanName(input: string): string {
  return stripEmphasis(input)
    .replace(/^[\s:–—|,;@<>=\-]+|[\s:–—|,;@<>=\-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Extract a leading SKU token if the text clearly starts with one. */
export function splitSkuAndName(input: string): { sku: string; name: string } {
  const text = cleanName(input);
  if (!text) return { sku: '', name: '' };

  const candidates: RegExp[] = [
    // [SKU-101] Brake Pad
    /^\[([A-Za-z0-9][A-Za-z0-9._/-]{1,23})\]\s*[-–—:|]?\s*(.+)$/,
    // SKU-101 Brake Pad / ITEM 22 Brake Pad
    /^((?:SKU|ITEM|CODE|PROD|ID)[-_#:]?[A-Za-z0-9._/-]*)\s+(.+)$/i,
    // PH-1001 Panadol / ABC_22 Augmentin / PH1001 Panadol
    /^([A-Z]{2,5}[-_]?\d{2,}[A-Za-z0-9._/-]*)\s+(.+)$/,
    // 10023 Brake Pad / 10023 - Brake Pad
    /^(\d{3,})(?:\s*[-–—|:]\s*|\s+)(.+)$/,
  ];

  for (let i = 0; i < candidates.length; i += 1) {
    const match = candidates[i].exec(text);
    if (!match) continue;
    const rawToken = match[1].trim();
    const rest = cleanName(match[2]);
    if (!rest) continue;
    if (i === 1 && !/\d/.test(rawToken)) continue; // "SKU Brake Pad" is a product name.
    if (i === 3 && rawToken.length < 3) continue;
    const sku = rawToken.replace(/[,;:]+$/g, '');
    return { sku, name: rest };
  }

  return { sku: '', name: text };
}

/** Parse one freeform line such as "Panadol 500mg - Rs. 1,450". */
export function parseFreeformLine(line: string): { sku: string; name: string; price: string } | null {
  const cleanedLine = stripListMarker(line).replace(/\t+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleanedLine) return null;
  if (/^[\s\-_=*•●▪◦.]+$/.test(cleanedLine)) return null;
  if (TITLE_HINT_RE.test(cleanedLine) && !/\d/.test(cleanedLine.split(/[-–—:=|@]/).pop() ?? '')) return null;

  const match = TRAILING_PRICE_RE.exec(cleanedLine);
  if (!match) return null;
  const left = match[1];
  const priceText = match[2].trim();
  if (!priceText || parsePrice(priceText) === null) return null;

  const { sku, name } = splitSkuAndName(left);
  if (!name) return null;

  // Headings that happen to end in a year ("Wholesale list Dec 2026").
  if (TITLE_HINT_RE.test(cleanedLine) && /\b(19|20)\d{2}$/.test(priceText)) return null;
  // Summary lines such as "Subtotal: 11,010" or "Grand Total - 21,860" are never products.
  if (isSubtotalRow([name, priceText])) return null;

  return { sku, name, price: priceText };
}

function isSeparatorRow(cells: string[]): boolean {
  const nonEmpty = cells.filter((cell) => cell.trim() !== '');
  return nonEmpty.length > 0 && nonEmpty.every((cell) => /^:?-{2,}:?$/.test(cell.trim()));
}

function splitDelimitedLine(line: string, delimiter: '\t' | '|'): string[] {
  let text = line;
  if (delimiter === '|') {
    text = text.trim();
    if (text.startsWith('|')) text = text.slice(1);
    if (text.endsWith('|')) text = text.slice(0, -1);
    return text.split('|').map((cell) => stripEmphasis(cell.trim()));
  }
  return text.split('\t').map((cell) => cell.trim());
}

function looksLikeHeaderRow(cells: string[]): boolean {
  return scoreHeaderCandidate(cells) >= 6;
}

/** Infer which column holds SKU, name, price, category, stock or barcode when no header exists. */
export function inferHeaderlessColumns(rows: string[][]): string[] {
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
  if (width === 0) return [];

  interface ColStats {
    index: number;
    values: string[];
    nonEmpty: number;
    numericFrac: number;
    currencyFrac: number;
    decimalFrac: number;
    plainIntFrac: number;
    textFrac: number;
    skuLikeFrac: number;
    barcodeFrac: number;
    medianNumeric: number;
  }

  const cols: ColStats[] = [];
  for (let c = 0; c < width; c += 1) {
    const values = rows.map((row) => (row[c] ?? '').trim());
    const nonEmptyValues = values.filter(Boolean);
    const n = nonEmptyValues.length;
    const numeric = nonEmptyValues.map((v) => parsePrice(v));
    const numericValues = numeric.filter((v): v is number => v !== null);
    const numericCount = numericValues.length;
    const textValues = nonEmptyValues.filter((v) => parsePrice(v) === null);
    const hasCurrency = nonEmptyValues.filter((v) => /(?:rs\.?|pkr|inr|usd|gbp|eur|aed|sar|₨|₹|\$|£|€|\/-)/i.test(v)).length;
    const hasDecimal = nonEmptyValues.filter((v) => /[.,]\d{1,2}$/.test(v) && !/\d,\d{3}$/.test(v)).length;
    const plainInt = nonEmptyValues.filter((v) => /^\d+$/.test(v)).length;
    const skuLike = nonEmptyValues.filter(
      (v) =>
        v.length >= 2 &&
        v.length <= 26 &&
        !/\s/.test(v) &&
        /[A-Za-z]/.test(v) &&
        /\d/.test(v) &&
        !new RegExp(`^${CURRENCY}`, 'i').test(v),
    ).length;
    const pureCode = nonEmptyValues.filter((v) => /^\d{3,}$/.test(v)).length;
    const barcode = nonEmptyValues.filter((v) => /^\d{8,14}$/.test(v)).length;
    const sortedNums = [...numericValues].sort((a, b) => a - b);
    const medianNumeric = sortedNums.length ? sortedNums[Math.floor(sortedNums.length / 2)] : 0;

    cols.push({
      index: c,
      values,
      nonEmpty: n,
      numericFrac: n ? numericCount / n : 0,
      currencyFrac: n ? hasCurrency / n : 0,
      decimalFrac: n ? hasDecimal / n : 0,
      plainIntFrac: n ? plainInt / n : 0,
      textFrac: n ? textValues.length / n : 0,
      skuLikeFrac: n ? Math.max(skuLike + pureCode, 0) / n : 0,
      barcodeFrac: n ? barcode / n : 0,
      medianNumeric,
    });
  }

  const assigned = new Map<number, string>();
  const used = new Set<number>();

  // 1) Price: numeric column, preferring currency/decimal formatting and larger amounts.
  let priceCol: ColStats | null = null;
  let bestPrice = 0;
  for (const col of cols) {
    if (col.nonEmpty === 0 || col.numericFrac < 0.6) continue;
    if (col.barcodeFrac > 0.6) continue;
    const textBefore = cols.some((other) => other.index < col.index && other.textFrac >= 0.5 && other.skuLikeFrac < 0.6);
    const score =
      col.numericFrac * 10 +
      col.currencyFrac * 12 +
      col.decimalFrac * 7 +
      (col.medianNumeric >= 100 ? 2 : 0) +
      (textBefore ? 5 : 0) -
      (col.skuLikeFrac > 0.8 && col.index === 0 && !textBefore ? 4 : 0);
    if (score > bestPrice) {
      bestPrice = score;
      priceCol = col;
    }
  }
  if (priceCol) {
    assigned.set(priceCol.index, 'price');
    used.add(priceCol.index);
  }
  const priceIndex = priceCol ? priceCol.index : Number.MAX_SAFE_INTEGER;

  // 2) Name: the strongest text column, preferring one before the price column.
  let nameCol: ColStats | null = null;
  let bestName = 0;
  for (const col of cols) {
    if (used.has(col.index) || col.nonEmpty === 0) continue;
    if (col.numericFrac >= 0.5) continue;
    const avgLen =
      col.values.filter(Boolean).reduce((sum, value) => sum + value.length, 0) / Math.max(col.nonEmpty, 1);
    const before = col.index < priceIndex ? 3 : 0;
    const score =
      col.textFrac * 10 +
      before +
      Math.min(avgLen, 20) * 0.12 +
      (1 - col.index / Math.max(width, 1)) * 2 -
      col.skuLikeFrac * 8;
    if (score > bestName) {
      bestName = score;
      nameCol = col;
    }
  }
  if (nameCol) {
    assigned.set(nameCol.index, 'name');
    used.add(nameCol.index);
  }
  const nameIndex = nameCol ? nameCol.index : Number.MAX_SAFE_INTEGER;

  // 3) SKU: token-like column (letters+digits) or a leading numeric code before the name.
  let skuCol: ColStats | null = null;
  let bestSku = 0;
  for (const col of cols) {
    if (used.has(col.index) || col.nonEmpty === 0) continue;
    const pureNumericCode = col.plainIntFrac >= 0.7 && col.index < nameIndex && col.index <= 1 && col.decimalFrac === 0 && col.currencyFrac === 0;
    const tokenLike = col.skuLikeFrac >= 0.6 && col.skuLikeFrac > 0;
    if (!tokenLike && !pureNumericCode) continue;
    if (col.index === 0 && col.numericFrac >= 0.6 && col.medianNumeric > 0 && !pureNumericCode) continue;
    const score =
      (tokenLike ? 10 : 7) * col.skuLikeFrac +
      (col.index < nameIndex ? 3 : -1) +
      (col.index === 0 ? 2.5 : 0) +
      (col.index <= 1 ? 1 : 0);
    if (score > bestSku) {
      bestSku = score;
      skuCol = col;
    }
  }
  if (skuCol) {
    assigned.set(skuCol.index, 'sku');
    used.add(skuCol.index);
  }

  // 4) Stock: remaining small integer column, ideally after price.
  let stockCol: ColStats | null = null;
  let bestStock = 0;
  for (const col of cols) {
    if (used.has(col.index) || col.nonEmpty === 0) continue;
    if (col.plainIntFrac < 0.6 || col.barcodeFrac > 0.5) continue;
    const score =
      col.plainIntFrac * 8 +
      (col.index > priceIndex ? 2 : 0) +
      (col.index > nameIndex ? 1 : 0) -
      (col.medianNumeric > 100000 ? 4 : 0);
    if (score > bestStock) {
      bestStock = score;
      stockCol = col;
    }
  }
  if (stockCol) {
    assigned.set(stockCol.index, 'stock');
    used.add(stockCol.index);
  }

  // 5) Barcode: long digit strings.
  let barcodeCol: ColStats | null = null;
  let bestBarcode = 0;
  for (const col of cols) {
    if (used.has(col.index) || col.barcodeFrac < 0.6) continue;
    if (col.barcodeFrac > bestBarcode) {
      bestBarcode = col.barcodeFrac;
      barcodeCol = col;
    }
  }
  if (barcodeCol) {
    assigned.set(barcodeCol.index, 'barcode');
    used.add(barcodeCol.index);
  }

  // 6) Category: remaining text column, ideally after the name.
  let categoryCol: ColStats | null = null;
  let bestCategory = 0;
  for (const col of cols) {
    if (used.has(col.index) || col.nonEmpty === 0 || col.textFrac < 0.5) continue;
    const score = col.textFrac * 10 + (col.index > nameIndex ? 2 : 0) + (col.index > priceIndex ? 1 : 0);
    if (score > bestCategory) {
      bestCategory = score;
      categoryCol = col;
    }
  }
  if (categoryCol) assigned.set(categoryCol.index, 'category');

  const labelFor: Record<string, string> = {
    sku: 'SKU',
    name: 'Product Name',
    price: 'Price',
    category: 'Category',
    stock: 'Stock',
    barcode: 'Barcode',
  };
  const headers: string[] = [];
  for (let c = 0; c < width; c += 1) {
    const field = assigned.get(c);
    headers.push(field ? labelFor[field] : `Column ${c + 1}`);
  }
  return headers;
}

/**
 * Parse pasted supplier text into a source table. Handles tab/pipe-separated tables
 * and freeform bullet/numbered lists with a deterministic trailing-price parser.
 */
export function parsePastedText(raw: string): PasteParseResult {
  const text = String(raw ?? '').replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ');
  const nonEmptyLines = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');

  if (nonEmptyLines.length === 0) {
    return { rows: [], itemCount: 0, skippedLines: [], mode: 'lines', note: 'Nothing to parse yet.' };
  }

  const tabLines = nonEmptyLines.filter((line) => line.includes('\t')).length;
  const pipeLines = nonEmptyLines.filter((line) => (line.match(/\|/g) ?? []).length >= 2).length;
  const useTabs = tabLines >= 2 && tabLines >= pipeLines;
  const usePipes = !useTabs && pipeLines >= 2;

  if (useTabs || usePipes) {
    const delimiter = useTabs ? '\t' : '|';
    const grid = nonEmptyLines
      .map((line) => splitDelimitedLine(line, delimiter))
      .filter((cells) => cells.some((cell) => cell.trim() !== ''))
      .filter((cells) => !isSeparatorRow(cells));
    if (grid.length > 0) {
      let width = 0;
      for (const row of grid) width = Math.max(width, row.length);
      const normalized = grid.map((row) => {
        const next = row.slice(0, width);
        while (next.length < width) next.push('');
        return next;
      });

      let hasHeader = looksLikeHeaderRow(normalized[0]);
      // A header row must not itself carry prices in every non-empty cell.
      if (hasHeader) {
        const dataLikeCells = normalized[0].filter((cell) => parsePrice(cell) !== null).length;
        if (dataLikeCells >= 2) hasHeader = false;
      }

      if (hasHeader) {
        return {
          rows: normalized,
          itemCount: Math.max(normalized.length - 1, 0),
          skippedLines: [],
          mode: 'delimited',
          note: `Table detected (${delimiter === '\t' ? 'tab' : 'pipe'} separated) with a header row — ${Math.max(normalized.length - 1, 0)} data rows.`,
        };
      }

      const headers = inferHeaderlessColumns(normalized);
      return {
        rows: [headers, ...normalized],
        itemCount: normalized.length,
        skippedLines: [],
        mode: 'delimited',
        note: `Headerless table detected — inferred columns (${headers.join(', ')}) for ${normalized.length} rows. Check the mapping in Step 2.`,
      };
    }
  }

  const dataRows: string[][] = [];
  const skippedLines: string[] = [];
  for (const line of nonEmptyLines) {
    const parsed = parseFreeformLine(line);
    if (parsed) {
      dataRows.push([parsed.sku, parsed.name, parsed.price]);
    } else {
      skippedLines.push(line);
    }
  }

  const skippedNote =
    skippedLines.length > 0
      ? ` · skipped ${skippedLines.length} line${skippedLines.length === 1 ? '' : 's'} with no trailing price`
      : '';
  return {
    rows: dataRows.length > 0 ? [['SKU', 'Product Name', 'Price'], ...dataRows] : [],
    itemCount: dataRows.length,
    skippedLines,
    mode: 'lines',
    note:
      dataRows.length > 0
        ? `Parsed ${dataRows.length} product${dataRows.length === 1 ? '' : 's'} from freeform text${skippedNote}.`
        : 'No product lines with a numeric price were found. Try a format like “Panadol 500mg - 1,450”.',
  };
}

/** Re-export for callers that only need a cleaned price preview. */
export { cleanPriceText };
