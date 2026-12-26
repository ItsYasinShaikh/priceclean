import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { extractPdfTable, type PdfPageInput, type PdfTextItem } from '../src/lib/pdfExtract';
import { autoDetectMapping, applyPricing, buildNormalizedRows, countFlaggedRows, countIssueRows, detectHeaderRow, isSectionRow, isSkippableRow, isSubtotalRow } from '../src/lib/table';
import { buildExportTable, buildUpdateResult } from '../src/lib/exporters';
import { formatMoney } from '../src/lib/pricing';
import { DEFAULT_RULES, type PriceRules } from '../src/types';

let passed = 0;
function test(name: string, fn: () => void): void {
  try {
    fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (error) {
    console.error(`  ✗ ${name}`);
    throw error;
  }
}

const here = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(here, 'fixtures', 'PriceClean_Hard_Stress_Test.pdf');

async function loadPdfPages(filePath: string): Promise<PdfPageInput[]> {
  const pdf = await pdfjs.getDocument({
    data: new Uint8Array(fs.readFileSync(filePath)),
    disableFontFace: true,
    useSystemFonts: false,
    isEvalSupported: false,
  }).promise;
  const pages: PdfPageInput[] = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const items: PdfTextItem[] = [];
    for (const raw of content.items) {
      if (!('str' in raw)) continue;
      const str = String(raw.str ?? '');
      if (!str.trim()) continue;
      const transform = raw.transform as number[];
      const fontSize = Math.hypot(transform[2] ?? 0, transform[3] ?? 0) || raw.height || 10;
      items.push({
        str,
        x: transform[4] ?? 0,
        y: transform[5] ?? 0,
        width: Math.max(raw.width ?? 0, 0),
        height: raw.height || fontSize,
        fontSize,
      });
    }
    const viewport = page.getViewport({ scale: 1 });
    pages.push({ width: viewport.width, height: viewport.height, items });
  }
  await pdf.destroy();
  return pages;
}

console.log('pdf table extraction — synthetic');
function textItem(str: string, x: number, y: number, fontSize = 10): PdfTextItem {
  return { str, x, y, width: str.length * fontSize * 0.5, height: fontSize, fontSize };
}

test('falls back to one line per row when no table columns can be detected', () => {
  const pages: PdfPageInput[] = [
    {
      width: 595,
      height: 842,
      items: [textItem('Wholesale list', 40, 780, 14), textItem('Panadol 500mg Rs. 1,450', 40, 740), textItem('Brufen 400mg Rs. 680', 40, 720)],
    },
  ];
  const result = extractPdfTable(pages);
  assert.equal(result.columns.length, 0);
  assert.deepEqual(result.rows, [['Wholesale list'], ['Panadol 500mg Rs. 1,450'], ['Brufen 400mg Rs. 680']]);
});

test('empty input yields no rows', () => {
  assert.deepEqual(extractPdfTable([]), { rows: [], columns: [] });
  assert.deepEqual(extractPdfTable([{ width: 595, height: 842, items: [] }]), { rows: [], columns: [] });
});

console.log('pdf table extraction — hard stress fixture');
const pages = await loadPdfPages(FIXTURE);
const extracted = extractPdfTable(pages);
const priceRules = (partial: Partial<PriceRules>): PriceRules => ({ ...DEFAULT_RULES, ...partial });

test('detects six columns and rebuilds 70 rows (54 products + 5 sections + 3 totals + preamble + header)', () => {
  assert.equal(pages.length, 4);
  assert.equal(extracted.columns.length, 6);
  const spans = extracted.columns.map((column) => `${column.x0}-${column.x1}`);
  assert.deepEqual(spans, ['40-85', '109-293', '314-365', '404-455', '478-497', '509-554']);
  assert.equal(extracted.rows.length, 70);
  // 7 preamble rows, 1 merged header, then 5 section rows + 3 total rows + 54 product rows.
  assert.equal(extracted.rows[0][0], 'AL-NOOR PHARMA & GENERAL WHOLESALE DISTRIBUTORS');
  assert.deepEqual(extracted.rows[7], [
    'Item Code /SKU',
    'Product Description (Strength /Pack)',
    'Category',
    'Trade Price',
    'Stock',
    'Barcode /Ref',
  ]);
  assert.equal(extracted.rows[8][0], '---SECTION A: ANALGESICS, FEVER & OTC ---');
  assert.deepEqual(extracted.rows[69], [
    'GRAND TOTAL (Reference Check Only — Do NOT Import as Product)',
    '',
    '',
    'Rs. 53,701.25',
    '14,918',
    '',
  ]);
  // Footer notes after GRAND TOTAL and repeated page headers/footers are gone.
  assert.equal(extracted.rows.some((row) => /CONFIDENTIAL TRADE RATE LIST|Page \d+ of|Prices? subject to/i.test(row.join(' '))), false);
});

test('header detection and auto-mapping work on the rebuilt rows', () => {
  const headerIndex = detectHeaderRow(extracted.rows);
  assert.equal(headerIndex, 7);
  assert.deepEqual(autoDetectMapping(extracted.rows[headerIndex]), {
    sku: 0,
    name: 1,
    price: 3,
    category: 2,
    stock: 4,
    barcode: 5,
    description: null,
  });
});

const normalizedResult = buildNormalizedRows(
  extracted.rows,
  detectHeaderRow(extracted.rows),
  autoDetectMapping(extracted.rows[detectHeaderRow(extracted.rows)]),
  true,
  {},
);
const normalized = normalizedResult.rows;
const bySku = new Map<string, (typeof normalized)[number][]>();
for (const row of normalized) {
  const key = row.sku.toUpperCase();
  bySku.set(key, [...(bySku.get(key) ?? []), row]);
}
const one = (sku: string) => {
  const list = bySku.get(sku) ?? [];
  assert.equal(list.length, 1, `expected exactly one row for ${sku}, got ${list.length}`);
  return list[0];
};

test('cleaning yields 54 product rows and skips 8 section/total rows', () => {
  assert.equal(normalized.length, 54);
  assert.equal(normalizedResult.skipped.length, 8);
  const reasons = normalizedResult.skipped.reduce<Record<string, number>>((acc, row) => {
    acc[row.reason] = (acc[row.reason] ?? 0) + 1;
    return acc;
  }, {});
  assert.deepEqual(reasons, { section: 5, subtotal: 3 });
  assert.equal(normalizedResult.skipped.filter((row) => row.reason === 'subtotal').length, 3);
  assert.deepEqual(
    normalizedResult.skipped.filter((row) => row.reason === 'subtotal').map((row) => row.cells[0].slice(0, 40)),
    [
      'Subtotal (Section A — Analgesics & OTC, ',
      'Subtotal (Sections B & C — Carried Forwa',
      'GRAND TOTAL (Reference Check Only — Do N',
    ],
  );
  assert.equal(normalized.some((row) => /^---SECTION|Subtotal|GRAND TOTAL/i.test(row.sku) || /^---SECTION|Subtotal|GRAND TOTAL/i.test(row.name)), false);
});

test('wrapped cells, hyphen line breaks and footnote markers are cleaned correctly', () => {
  const panadol = one('PHM-101');
  assert.equal(panadol.name, 'Paracetamol Extra 500/65mg (200s, Carton)');
  assert.equal(panadol.category, 'Analgesics');
  assert.equal(panadol.stock, '240');
  assert.equal(panadol.barcode, '896100101');
  assert.equal(panadol.rawPrice, 'Rs. 1,450.00');
  assert.equal(panadol.cleanedPrice, '1450.00');
  assert.equal(panadol.basePrice, 1450);
  assert.deepEqual(panadol.issues, []);

  // Footnote marker on the price ("Rs. 590.00*") must not break the price.
  const saline = one('PHM-110');
  assert.equal(saline.rawPrice, 'Rs. 590.00*');
  assert.equal(saline.cleanedPrice, '590.00');
  assert.equal(saline.basePrice, 590);
  assert.equal(saline.category, 'ENT /OTC');
  assert.equal(saline.barcode, '896100110');
  assert.deepEqual(saline.issues, []);

  // Footnote marker on the product name is not part of the name.
  const ibuprofen = one('PHM-102');
  assert.equal(ibuprofen.name, 'Ibuprofen 400mg Film-Coated Tabs (50s, Box)');
  assert.equal(ibuprofen.basePrice, 680);
  assert.deepEqual(ibuprofen.issues, []);

  // Hyphenated words wrapped at the hyphen join without a stray space.
  assert.equal(one('SRG-603').name, 'Infrared Forehead Thermometer Non-Contact');
  assert.equal(one('SRG-604').name, 'Disposable Nitrile Exam Gloves, Powder-Free (100s)');

  // Other mixed price formats survive.
  assert.equal(one('PHM-103').basePrice, 1120);
  assert.equal(bySku.get('PHM-104')?.[0].name, 'Naproxen Sodium 550mg Tabs (20s, Blister)');
  assert.equal(one('CHR-303').basePrice, 1290);
  assert.equal(one('SRG-610').rawPrice, 'Rs. 380/-');
  assert.equal(one('SRG-610').basePrice, 380);
});

test('flags exactly the seeded traps: 5 bad prices, 1 missing SKU, 2 duplicate-SKU rows', () => {
  const counts = countIssueRows(normalized);
  assert.deepEqual(counts, { 'missing-name': 0, 'missing-sku': 1, 'duplicate-sku': 2, 'bad-price': 5 });
  assert.equal(countFlaggedRows(normalized), 8);

  const badPriceSkus = normalized.filter((row) => row.issues.includes('bad-price')).map((row) => row.sku).sort();
  assert.deepEqual(badPriceSkus, ['ABX-207', 'ABX-210', 'DRM-506', 'SRG-608', 'VIT-407']);
  assert.equal(one('ABX-207').rawPrice, 'TBD');
  assert.equal(one('ABX-210').rawPrice, 'Ask Sales');
  assert.equal(one('VIT-407').rawPrice, '0.00');
  assert.equal(one('DRM-506').rawPrice, 'Out of Stock');
  assert.equal(one('SRG-608').rawPrice, '-150.00');

  // Missing-SKU row stays its own row (not glued to the row above) and keeps all its values.
  const missingSku = normalized.filter((row) => row.issues.includes('missing-sku'));
  assert.equal(missingSku.length, 1);
  assert.equal(missingSku[0].sku, '');
  assert.equal(missingSku[0].name, 'Missing SKU Cough Syrup Honey/Lemon 120ml');
  assert.equal(missingSku[0].category, 'OTC Syrup');
  assert.equal(missingSku[0].basePrice, 340);
  assert.equal(missingSku[0].stock, '75');
  assert.equal(missingSku[0].barcode, '896100107');

  // Case-insensitive duplicate SKUs (phm-104 / PHM-104) are both flagged and both kept.
  const duplicates = normalized.filter((row) => row.issues.includes('duplicate-sku'));
  assert.equal(duplicates.length, 2);
  assert.deepEqual(duplicates.map((row) => row.sku), ['phm-104', 'PHM-104']);
  assert.equal(duplicates[0].basePrice, 425.5);
  assert.equal(duplicates[1].basePrice, 455);
});

test('+7% pricing exports the 49 valid rows and leaves the 5 bad-price rows out', () => {
  const priced = applyPricing(normalized, priceRules({ percent: '7' }), {});
  const result = buildUpdateResult(priced, null);
  assert.equal(result.records.length, 49);
  const panadol = result.records.find((record) => record.sku === 'PHM-101');
  assert.ok(panadol);
  assert.equal(panadol.oldPrice, 1450);
  assert.equal(panadol.newPrice, 1551.5);
  assert.equal(formatMoney(panadol.newPrice), '1551.50');
  const saline = result.records.find((record) => record.sku === 'PHM-110');
  assert.ok(saline);
  assert.equal(saline.newPrice, 631.3);
  assert.equal(result.records.some((record) => ['ABX-207', 'ABX-210', 'DRM-506', 'SRG-608', 'VIT-407'].includes(record.sku)), false);
  assert.equal(result.records.some((record) => record.sku === ''), true);
  const daraz = buildExportTable(result.records, 'daraz', 'Al-Noor Test Store');
  assert.equal(daraz.rows.length, 49);
  assert.equal(daraz.columns.length, 7);
  // Names are clean of supplier footnote markers in exported files.
  assert.equal(daraz.objects.some((row) => /\*/.test(row['Product Name'])), false);
});

console.log('table helpers — new edge cases');
test('subtotal detection accepts qualifiers but not product names', () => {
  assert.equal(isSubtotalRow(['Subtotal (Section A — Analgesics & OTC, Approx. Unit Sum)', '', '', 'Rs. 6,046.00']), true);
  assert.equal(isSubtotalRow(['Subtotal (Sections B & C — Carried Forward)', '', '', 'Rs. 16,130.75']), true);
  assert.equal(isSubtotalRow(['GRAND TOTAL (Reference Check Only — Do NOT Import as Product)', '', '', 'Rs. 53,701.25']), true);
  assert.equal(isSubtotalRow(['Total: Rs. 5,000']), true);
  assert.equal(isSubtotalRow(['Total (approx)']), true);
  assert.equal(isSubtotalRow(['Total Care Shampoo', '450']), false);
  assert.equal(isSubtotalRow(['Total Eclipse Sunglasses', '990']), false);
  assert.equal(isSubtotalRow(['Subtotalia Cream', '250']), false);
  assert.equal(isSubtotalRow(['---SECTION A: ANALGESICS, FEVER & OTC ---']), false);
});

test('section headings are detected and skippable', () => {
  assert.equal(isSectionRow(['---SECTION A: ANALGESICS, FEVER & OTC ---', '', '', '', '', '']), true);
  assert.equal(isSectionRow(['SECTION B — Antibiotics']), true);
  assert.equal(isSectionRow(['Section 3: Derma', '']), true);
  assert.equal(isSkippableRow(['---SECTION A: ANALGESICS, FEVER & OTC ---']), 'section');
  assert.equal(isSkippableRow(['PHM-101', 'Paracetamol', '1450']), null);
  assert.equal(isSkippableRow(['', '', '']), 'blank');
  assert.equal(isSectionRow(['Sectional Sofa Cover', '1200']), false);
});

await (async () => {
  console.log(`\n${passed} PDF checks passed.`);
})();
