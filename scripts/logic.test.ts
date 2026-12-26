import assert from 'node:assert/strict';
import {
  applyPriceRules,
  cleanPriceText,
  formatMoney,
  formatSignedMoney,
  parsePrice,
  parsePositivePrice,
  withSkuAffixes,
} from '../src/lib/pricing';
import {
  applyPricing,
  autoDetectMapping,
  buildNormalizedRows,
  countFlaggedRows,
  countIssueRows,
  detectHeaderRow,
  isSectionRow,
  isSubtotalRow,
  scoreHeaderCandidate,
} from '../src/lib/table';
import { parseFreeformLine, parsePastedText } from '../src/lib/paste';
import { SAMPLE_PRODUCT_COUNT, makeSampleSource } from '../src/lib/sample';
import { buildExportTable, buildUpdateResult, tableToCsv } from '../src/lib/exporters';
import { normalizeSku, slugify } from '../src/lib/text';
import type { InventoryData, PriceRules, RowEdits } from '../src/types';
import { DEFAULT_RULES } from '../src/types';
import Papa from 'papaparse';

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

const rules = (partial: Partial<PriceRules>): PriceRules => ({ ...DEFAULT_RULES, ...partial });

console.log('pricing');
test('cleans currency strings and /- suffixes', () => {
  assert.equal(cleanPriceText('Rs. 1,450'), '1450');
  assert.equal(cleanPriceText('PKR 2,100.00'), '2100.00');
  assert.equal(cleanPriceText('1,120/-'), '1120');
  assert.equal(cleanPriceText('£7.50'), '7.50');
  assert.equal(cleanPriceText('  Rs 99,999.99  '), '99999.99');
  assert.equal(cleanPriceText('1 250'), '1250');
  assert.equal(parsePrice('Rs. 1,450'), 1450);
  assert.equal(parsePrice('PKR 2,100.00'), 2100);
  assert.equal(parsePrice('1,120/-'), 1120);
  assert.equal(parsePrice('Call for price'), null);
  assert.equal(parsePrice('Rs. 1,450 (incl. tax)'), null);
  assert.equal(parsePrice(''), null);
  assert.equal(parsePositivePrice('0'), null);
  assert.equal(parsePositivePrice('-50'), null);
  assert.equal(parsePositivePrice('0.5'), 0.5);
});

test('strips supplier footnote markers from prices', () => {
  assert.equal(cleanPriceText('Rs. 590.00*'), '590.00');
  assert.equal(parsePrice('Rs. 590.00*'), 590);
  assert.equal(parsePrice('PKR 1,450.00 †'), 1450);
  assert.equal(parsePrice('1,120/-*'), 1120);
  assert.equal(parsePrice('Rs. 1,450.00**'), 1450);
  assert.equal(parsePrice('450§'), 450);
  assert.equal(parsePrice('*'), null);
  assert.equal(parsePositivePrice('0.00*'), null);
  assert.equal(parsePositivePrice('-150.00*'), null);
});

test('percentage, fixed fee and rounding modes are deterministic', () => {
  assert.equal(applyPriceRules(1450, rules({ percent: '7' })), 1551.5);
  assert.equal(formatMoney(applyPriceRules(1450, rules({ percent: '7' }))), '1551.50');
  assert.equal(applyPriceRules(1000, rules({ percent: '35' })), 1350);
  assert.equal(applyPriceRules(1000, rules({ percent: '-5' })), 950);
  assert.equal(applyPriceRules(1000, rules({ percent: '10', fixed: '200' })), 1300);
  assert.equal(applyPriceRules(1000, rules({ percent: '10', fixed: '-100' })), 1000);
  assert.equal(applyPriceRules(1450, rules({ percent: '7', rounding: 'nearest-1' })), 1552);
  assert.equal(applyPriceRules(1450, rules({ percent: '7', rounding: 'nearest-5' })), 1550);
  assert.equal(applyPriceRules(1450, rules({ percent: '7', rounding: 'nearest-10' })), 1550);
  assert.equal(applyPriceRules(1450, rules({ percent: '7', rounding: 'nearest-50' })), 1550);
  assert.equal(applyPriceRules(1000, rules({ percent: '12', rounding: 'nearest-10' })), 1120);
  assert.equal(applyPriceRules(1450, rules({ percent: '7', rounding: 'end-99' })), 1550.99);
  assert.equal(applyPriceRules(1450, rules({ percent: '7', rounding: 'end-95' })), 1550.95);
  assert.equal(applyPriceRules(1000, rules({ rounding: 'end-99' })), 999.99);
  assert.equal(applyPriceRules(999.5, rules({ rounding: 'end-99' })), 998.99);
  assert.equal(applyPriceRules(999.99, rules({ rounding: 'end-99' })), 999.99);
  assert.equal(applyPriceRules(999.5, rules({ rounding: 'end-95' })), 998.95);
  assert.equal(applyPriceRules(1000, rules({ percent: '0.5' })), 1005);
  assert.equal(applyPriceRules(100.005, rules({ percent: '0' })), 100.01);
  assert.equal(applyPriceRules(1000, rules({ percent: '0', fixed: '-2000' })), 0);
  assert.equal(withSkuAffixes('PH-1001', { prefix: 'PHM-', suffix: '-R' }), 'PHM-PH-1001-R');
  assert.equal(withSkuAffixes('', { prefix: 'PHM-', suffix: '-R' }), '');
  assert.equal(formatSignedMoney(107), '+107');
  assert.equal(formatSignedMoney(-12.5), '−12.50');
  assert.equal(formatSignedMoney(0), '0');
});

console.log('header detection and mapping');
test('detects the sample header row and maps all six columns', () => {
  const sample = makeSampleSource().sheets[0].rows;
  const headerIndex = detectHeaderRow(sample);
  assert.equal(headerIndex, 3);
  const mapping = autoDetectMapping(sample[headerIndex]);
  assert.deepEqual(mapping, { sku: 0, name: 1, price: 2, category: 3, stock: 4, barcode: 5, description: null });
});

test('handles alternate supplier headers', () => {
  const mapping = autoDetectMapping(['Code', 'Item', 'Wholesale Rate (Rs)', 'Group', 'Qty', 'EAN-13']);
  assert.deepEqual(mapping, { sku: 0, name: 1, price: 2, category: 3, stock: 4, barcode: 5, description: null });
  const woo = autoDetectMapping(['Type', 'SKU', 'Name', 'Published', 'Regular price', 'Stock', 'Categories']);
  assert.equal(woo.sku, 1);
  assert.equal(woo.name, 2);
  assert.equal(woo.price, 4);
  assert.equal(woo.stock, 5);
  assert.equal(woo.category, 6);
  const shopify = autoDetectMapping(['Handle', 'Title', 'Vendor', 'Type', 'Tags', 'Published', 'Variant SKU', 'Variant Inventory Qty', 'Variant Price', 'Status']);
  assert.equal(shopify.name, 1);
  assert.equal(shopify.sku, 6);
  assert.equal(shopify.price, 8);
  assert.equal(shopify.category, 3);
  assert.equal(shopify.stock, 7);
});

test('subtotal detection catches totals but not product names', () => {
  assert.equal(isSubtotalRow(['', 'Subtotal', 'PKR 11,010']), true);
  assert.equal(isSubtotalRow(['', 'Grand Total', 'PKR 21,860']), true);
  assert.equal(isSubtotalRow(['Total', '21,860']), true);
  assert.equal(isSubtotalRow(['', '', 'Total Amount:', '21,860']), true);
  assert.equal(isSubtotalRow(['Total Care Shampoo', '450']), false);
  assert.equal(isSubtotalRow(['Total Eclipse Sunglasses', '990']), false);
  assert.equal(isSubtotalRow(['PH-1', 'Total Body Wash', '450']), false);
  assert.equal(isSubtotalRow(['', '', '']), false);
});

test('subtotal detection accepts qualifiers and section headings are skippable', () => {
  assert.equal(isSubtotalRow(['Subtotal (Section A — Analgesics & OTC, Approx. Unit Sum)', '', '', 'Rs. 6,046.00']), true);
  assert.equal(isSubtotalRow(['Subtotal (Sections B & C — Carried Forward)', '', '', 'Rs. 16,130.75']), true);
  assert.equal(isSubtotalRow(['GRAND TOTAL (Reference Check Only — Do NOT Import as Product)', '', '', 'Rs. 53,701.25']), true);
  assert.equal(isSubtotalRow(['Total: Rs. 5,000']), true);
  assert.equal(isSubtotalRow(['Total (approx)']), true);
  assert.equal(isSubtotalRow(['Subtotalia Cream', '250']), false);
  assert.equal(isSectionRow(['---SECTION A: ANALGESICS, FEVER & OTC ---', '', '', '', '', '']), true);
  assert.equal(isSectionRow(['SECTION B — Antibiotics']), true);
  assert.equal(isSectionRow(['Section 3: Derma', '']), true);
  assert.equal(isSectionRow(['Sectional Sofa Cover', '1200']), false);
  assert.equal(isSectionRow(['PHM-101', 'Paracetamol Extra', '1450']), false);
});

test('a single-cell prose sentence never scores as a header row', () => {
  const subject = ['SUBJECT: Revised Wholesale Trade Price List — Effective 01 January 2027 (Supersedes Nov 2026 Circular)'];
  assert.equal(scoreHeaderCandidate(subject), 0);
  assert.ok(scoreHeaderCandidate(['Item Code /SKU', 'Product Description (Strength /Pack)', 'Category', 'Trade Price', 'Stock', 'Barcode /Ref']) > 0);
  const rows = [subject, ['Document Ref: ANP/RL/2026-12-HARD | Currency: PKR'], ['---SECTION A: ANALGESICS ---'], ['Item Code', 'Product Description', 'Category', 'Trade Price', 'Stock', 'Barcode']];
  assert.equal(detectHeaderRow(rows), 3);
});

test('trailing footnote markers are trimmed from mapped product fields', () => {
  const rows = [
    ['SKU', 'Product Name', 'Trade Price'],
    ['A-1', 'Ibuprofen 400mg (50s, Box)*', 'Rs. 680*'],
    ['A-2', 'Plain Name', '100'],
  ];
  const normalized = buildNormalizedRows(rows, 0, autoDetectMapping(rows[0]), true, {}).rows;
  assert.equal(normalized[0].sku, 'A-1');
  assert.equal(normalized[0].name, 'Ibuprofen 400mg (50s, Box)');
  assert.equal(normalized[0].rawPrice, 'Rs. 680*');
  assert.equal(normalized[0].basePrice, 680);
  assert.deepEqual(normalized[0].issues, []);
});

console.log('sample cleaning');
test('sample cleans to 15 products, skips blank/subtotal rows, flags one missing SKU', () => {
  const sample = makeSampleSource().sheets[0].rows;
  const headerIndex = detectHeaderRow(sample);
  const mapping = autoDetectMapping(sample[headerIndex]);
  const { rows, skipped } = buildNormalizedRows(sample, headerIndex, mapping, true, {});
  assert.equal(rows.length, SAMPLE_PRODUCT_COUNT);
  assert.equal(skipped.length, 5);
  const counts = countIssueRows(rows);
  assert.equal(counts['missing-sku'], 1);
  assert.equal(counts['bad-price'], 0);
  assert.equal(counts['duplicate-sku'], 0);
  assert.equal(countFlaggedRows(rows), 1);
  assert.equal(rows[0].basePrice, 1450);
  assert.equal(rows[1].basePrice, 2100);
  assert.equal(rows[3].basePrice, 1120);
  assert.equal(rows[6].category, 'Antibiotics');
  assert.equal(rows[13].name, 'Vitamin D3 2000IU Softgels (Pack of 60)');
  assert.equal(rows[13].sku, 'VIT-4001');
  assert.deepEqual(rows[13].issues, []);
  assert.equal(rows[14].name, 'Vitamin C 1000mg Effervescent (Tube of 20)');
  assert.equal(rows[14].sku, '');
  assert.deepEqual(rows[14].issues, ['missing-sku']);
});

test('auto-skip off keeps every row; bad prices and duplicates are flagged', () => {
  const rows = [
    ['SKU', 'Product', 'Price'],
    ['A-1', 'Panadol', 'Rs. 1,450'],
    ['A-1', 'Panadol Extra', 'Rs. 1,500'],
    ['', 'Bad price item', 'Call for price'],
    ['', '', ''],
    ['', 'Subtotal', '2,950'],
  ];
  const mapping = autoDetectMapping(rows[0]);
  const withSkip = buildNormalizedRows(rows, 0, mapping, true, {});
  assert.equal(withSkip.rows.length, 3);
  assert.equal(withSkip.skipped.length, 2);
  const counts = countIssueRows(withSkip.rows);
  assert.deepEqual(counts, { 'missing-name': 0, 'missing-sku': 1, 'duplicate-sku': 2, 'bad-price': 1 });
  const noSkip = buildNormalizedRows(rows, 0, mapping, false, {});
  assert.equal(noSkip.rows.length, 5);
  assert.equal(noSkip.skipped.length, 0);
});

test('pricing protects manual overrides and flags invalid ones', () => {
  const rows = [
    ['SKU', 'Product', 'Price'],
    ['A-1', 'Good', '1000'],
    ['A-2', 'Manual', '1000'],
    ['A-3', 'Bad manual', '1000'],
    ['A-4', 'Bad base manual rescue', 'Call for price'],
  ];
  const mapping = autoDetectMapping(rows[0]);
  const normalized = buildNormalizedRows(rows, 0, mapping, true, {}).rows;
  const edits: RowEdits = {
    'row-2': { newPrice: '1234.5' },
    'row-3': { newPrice: 'abc' },
    'row-4': { newPrice: 'Rs. 700' },
  };
  const priced = applyPricing(normalized, rules({ percent: '10' }), edits);
  assert.equal(priced[0].finalPrice, 1100);
  assert.equal(priced[1].finalPrice, 1234.5);
  assert.equal(priced[1].computedPrice, 1100);
  assert.equal(priced[2].finalPrice, null);
  assert.ok(priced[2].issues.includes('bad-price'));
  assert.equal(priced[3].finalPrice, 700);
  assert.ok(priced[3].issues.includes('bad-price'));
});

test('editing SKU resolves duplicate flags via shared edits', () => {
  const rows = [
    ['SKU', 'Product', 'Price'],
    ['A-1', 'One', '100'],
    ['A-1', 'Two', '200'],
  ];
  const mapping = autoDetectMapping(rows[0]);
  const edits: RowEdits = { 'row-2': { sku: 'A-2' } };
  const normalized = buildNormalizedRows(rows, 0, mapping, true, edits).rows;
  assert.equal(countIssueRows(normalized)['duplicate-sku'], 0);
});

console.log('paste parsing');
test('parses the three documented freeform formats', () => {
  assert.deepEqual(parseFreeformLine('Panadol 500mg - Rs. 1,450'), { sku: '', name: 'Panadol 500mg', price: 'Rs. 1,450' });
  assert.deepEqual(parseFreeformLine('Augmentin 625: 2100'), { sku: '', name: 'Augmentin 625', price: '2100' });
  assert.deepEqual(parseFreeformLine('SKU-101 Brake Pad 3500'), { sku: 'SKU-101', name: 'Brake Pad', price: '3500' });
});

test('handles bullets, bold text, decimals, suffix currencies, en dashes', () => {
  assert.deepEqual(parseFreeformLine('• *PH-2001 Vitamin C 1000mg* – Rs. 690.50'), { sku: 'PH-2001', name: 'Vitamin C 1000mg', price: 'Rs. 690.50' });
  assert.deepEqual(parseFreeformLine('1. **Omega 3 Fish Oil** - 2,450 PKR'), { sku: '', name: 'Omega 3 Fish Oil', price: '2,450 PKR' });
  assert.deepEqual(parseFreeformLine('- Cough Syrup 120ml = 385/-'), { sku: '', name: 'Cough Syrup 120ml', price: '385/-' });
  assert.deepEqual(parseFreeformLine('PH-1001 Panadol 500mg - 1,450'), { sku: 'PH-1001', name: 'Panadol 500mg', price: '1,450' });
  assert.deepEqual(parseFreeformLine('Vitamin D3 2000IU Softgels 2450'), { sku: '', name: 'Vitamin D3 2000IU Softgels', price: '2450' });
  assert.equal(parseFreeformLine('Panadol 500mg'), null);
  assert.equal(parseFreeformLine('Panadol 500mg - Ask for price'), null);
  assert.equal(parseFreeformLine('ABC Pharma — Wholesale Price List Dec 2026'), null);
});

test('parses a freeform list and reports skipped headings', () => {
  const text = `ABC Pharma Price List — Dec 2026
• Panadol 500mg - Rs. 1,450
• Augmentin 625: 2100
SKU-101 Brake Pad 3500
- Vitamin C 1000mg - 690
Total: 7240
`;
  const parsed = parsePastedText(text);
  assert.equal(parsed.mode, 'lines');
  assert.equal(parsed.itemCount, 4);
  assert.deepEqual(parsed.rows[0], ['SKU', 'Product Name', 'Price']);
  assert.deepEqual(parsed.rows[1], ['', 'Panadol 500mg', 'Rs. 1,450']);
  assert.deepEqual(parsed.rows[2], ['', 'Augmentin 625', '2100']);
  assert.deepEqual(parsed.rows[3], ['SKU-101', 'Brake Pad', '3500']);
  assert.deepEqual(parsed.rows[4], ['', 'Vitamin C 1000mg', '690']);
  // Title + Total line skipped; Total also parses as subtotal and is removed in Step 2.
  assert.ok(parsed.skippedLines.length >= 1);
});

test('parses tab-separated tables with headers', () => {
  const text = 'SKU\tProduct Name\tPrice\tCategory\nPH-1\tPanadol 500mg\tRs. 1,450\tPain Relief\nPH-2\tAugmentin 625\t2,100\tAntibiotics\n';
  const parsed = parsePastedText(text);
  assert.equal(parsed.mode, 'delimited');
  assert.equal(parsed.itemCount, 2);
  assert.deepEqual(parsed.rows[0], ['SKU', 'Product Name', 'Price', 'Category']);
  const mapping = autoDetectMapping(parsed.rows[0]);
  assert.equal(mapping.sku, 0);
  assert.equal(mapping.name, 1);
  assert.equal(mapping.price, 2);
  assert.equal(mapping.category, 3);
});

test('infers columns in headerless tab tables', () => {
  const text = 'SKU-101\tBrake Pad\t3500\tAutomotive\t12\nSKU-102\tOil Filter\t1250\tAutomotive\t8\nSKU-103\tAir Filter\t900\tAutomotive\t20';
  const parsed = parsePastedText(text);
  assert.equal(parsed.mode, 'delimited');
  assert.deepEqual(parsed.rows[0], ['SKU', 'Product Name', 'Price', 'Category', 'Stock']);
  const mapping = autoDetectMapping(parsed.rows[0]);
  assert.equal(mapping.sku, 0);
  assert.equal(mapping.name, 1);
  assert.equal(mapping.price, 2);
  assert.equal(mapping.category, 3);
  assert.equal(mapping.stock, 4);
});

test('parses markdown-style pipe tables', () => {
  const text = '| SKU | Product Name | Price |\n| --- | --- | --- |\n| PH-1 | Panadol | 1450 |\n| PH-2 | Brufen | 780 |';
  const parsed = parsePastedText(text);
  assert.equal(parsed.mode, 'delimited');
  assert.equal(parsed.itemCount, 2);
  assert.deepEqual(parsed.rows[0], ['SKU', 'Product Name', 'Price']);
});

console.log('update mode + exports');
function sampleInventory(overrides: Partial<Record<'p1' | 'p2' | 'extra', number>> = {}): InventoryData {
  return {
    fileName: 'store.csv',
    totalRows: 3,
    ignoredRows: 0,
    warnings: [],
    items: [
      { id: 'p1', sku: 'PH-1001', name: 'Panadol 500mg Tablets (Pack of 10)', category: 'Store Pain', stock: '50', barcode: '', description: '', price: overrides.p1 ?? 1450 },
      { id: 'p2', sku: 'ph-1002', name: 'Augmentin 625mg Tablets (Pack of 6)', category: 'Store Anti', stock: '20', barcode: '', description: '', price: overrides.p2 ?? 2100 },
      { id: 'extra', sku: 'OLD-77', name: 'Existing Only Product', category: 'Store Misc', stock: '5', barcode: '123', description: '', price: overrides.extra ?? 999 },
    ],
  };
}

function samplePriced(percent: string) {
  const sample = makeSampleSource().sheets[0].rows;
  const headerIndex = detectHeaderRow(sample);
  const mapping = autoDetectMapping(sample[headerIndex]);
  const normalized = buildNormalizedRows(sample, headerIndex, mapping, true, {}).rows;
  return applyPricing(normalized, rules({ percent }), {});
}

test('update mode updates matched prices, appends new items, retains the rest', () => {
  const priced = samplePriced('7');
  const inventory = sampleInventory();
  const before = buildUpdateResult(priced, null);
  assert.equal(before.records.length, 15);
  assert.equal(before.active, false);
  assert.equal(before.records[0].oldPrice, 1450);
  assert.equal(before.records[0].newPrice, 1551.5);

  const result = buildUpdateResult(priced, inventory, { prefix: 'PHM-', suffix: '-PK' });
  assert.equal(result.active, true);
  assert.equal(result.updatedCount, 2);
  assert.equal(result.unchangedCount, 0);
  assert.equal(result.newCount, 13);
  assert.equal(result.retainedCount, 1);
  assert.equal(result.records.length, 16);
  const updated = result.records.find((record) => record.sku === 'PH-1001');
  assert.ok(updated);
  assert.equal(updated.status, 'updated');
  assert.equal(updated.oldPrice, 1450);
  assert.equal(updated.newPrice, 1551.5);
  // Only the price changes for matched store items: SKU, category, stock come from the inventory.
  assert.equal(updated.category, 'Store Pain');
  assert.equal(updated.stock, '50');
  assert.equal(updated.sku, 'PH-1001');
  const newItems = result.records.filter((record) => record.status === 'new');
  assert.equal(newItems.length, 13);
  // SKU affixes only apply to new items in update mode.
  assert.ok(newItems.some((record) => record.sku === 'PHM-PH-1003-PK'));
  const retained = result.records.find((record) => record.status === 'retained');
  assert.equal(retained?.sku, 'OLD-77');
  assert.equal(retained?.newPrice, 999);
});

test('update mode handles unchanged prices and normalized-name matching', () => {
  const rows = [
    ['Code', 'Product', 'Price'],
    ['PH-1001', 'Panadol 500mg Tablets (Pack of 10)', '1551.50'],
    ['NEW-SKU', '  augmentin 625mg tablets pack of 6 ', '2100'],
    ['NEW-2', 'Brand New Item', '500'],
  ];
  const mapping = autoDetectMapping(rows[0]);
  const priced = applyPricing(buildNormalizedRows(rows, 0, mapping, true, {}).rows, rules({}), {});
  const inventory: InventoryData = {
    fileName: 'store.csv',
    totalRows: 2,
    ignoredRows: 0,
    warnings: [],
    items: [
      { id: 'p1', sku: 'PH-1001', name: 'Panadol 500mg Tablets (Pack of 10)', category: 'Pain', stock: '1', barcode: '', description: '', price: 1551.5 },
      { id: 'p2', sku: 'OLD-AMOX', name: 'Augmentin 625mg Tablets (Pack of 6)', category: 'Anti', stock: '2', barcode: '', description: '', price: 2100 },
    ],
  };
  const result = buildUpdateResult(priced, inventory);
  assert.equal(result.updatedCount, 0);
  assert.equal(result.unchangedCount, 2);
  assert.equal(result.newCount, 1);
  assert.equal(result.retainedCount, 0);
  assert.equal(result.matchByRowId['row-1'].status, 'unchanged');
  assert.equal(result.matchByRowId['row-1'].matchBy, 'sku');
  assert.equal(result.matchByRowId['row-2'].status, 'unchanged');
  assert.equal(result.matchByRowId['row-2'].matchBy, 'name');
  // Matched via name: existing store SKU is preserved.
  const matchedByName = result.records.find((record) => record.origin === 'existing' && record.name.startsWith('Augmentin'));
  assert.equal(matchedByName?.sku, 'OLD-AMOX');
  assert.equal(result.matchByRowId['row-3'].status, 'new');
});

test('slow duplicate supplier rows do not overwrite one store item twice', () => {
  const rows = [
    ['SKU', 'Product', 'Price'],
    ['A-1', 'Product One', '100'],
    ['A-1', 'Product One Duplicate', '200'],
  ];
  const priced = applyPricing(buildNormalizedRows(rows, 0, autoDetectMapping(rows[0]), true, {}).rows, rules({}), {});
  const inventory: InventoryData = { fileName: 'store.csv', totalRows: 1, ignoredRows: 0, warnings: [], items: [{ id: 'i1', sku: 'A-1', name: 'Product One', category: '', stock: '', barcode: '', description: '', price: 100 }] };
  const result = buildUpdateResult(priced, inventory);
  assert.equal(result.unchangedCount, 1);
  assert.equal(result.newCount, 1);
  assert.equal(result.records.find((record) => record.origin === 'supplier')?.newPrice, 200);
  assert.equal(result.records.find((record) => record.origin === 'existing')?.newPrice, 100);
});

test('export schemas have exact columns and clean values', () => {
  const priced = samplePriced('7');
  const records = buildUpdateResult(priced, null).records;
  const shopify = buildExportTable(records, 'shopify', 'Acme Pharmacy');
  assert.deepEqual(shopify.columns, ['Handle', 'Title', 'Vendor', 'Type', 'Tags', 'Published', 'Variant SKU', 'Variant Inventory Qty', 'Variant Price', 'Status']);
  const panadol = shopify.objects.find((row) => row.Title === 'Panadol 500mg Tablets (Pack of 10)');
  assert.ok(panadol);
  assert.equal(panadol.Handle, 'panadol-500mg-tablets-pack-of-10');
  assert.equal(panadol.Vendor, 'Acme Pharmacy');
  assert.equal(panadol.Published, 'TRUE');
  assert.equal(panadol['Variant SKU'], 'PH-1001');
  assert.equal(panadol['Variant Inventory Qty'], '120');
  assert.equal(panadol['Variant Price'], '1551.50');
  assert.equal(panadol.Status, 'active');

  const woo = buildExportTable(records, 'woocommerce', 'Acme');
  assert.deepEqual(woo.columns, ['Type', 'SKU', 'Name', 'Published', 'Regular price', 'Stock', 'Categories']);
  assert.equal(woo.rows[0][0], 'simple');
  assert.equal(woo.rows[0][4], '1551.50');
  assert.equal(woo.rows[0][5], '120');

  const daraz = buildExportTable(records, 'daraz', 'Acme');
  assert.deepEqual(daraz.columns, ['SKU', 'Product Name', 'Old Price', 'New Price', 'Category', 'Stock', 'Barcode']);
  assert.equal(daraz.rows[0][2], '1450.00');
  assert.equal(daraz.rows[0][3], '1551.50');
  assert.equal(daraz.rows[0][6], '8964000123456');

  const csv = tableToCsv(shopify);
  const parsed = Papa.parse<string[]>(csv, { skipEmptyLines: true });
  assert.deepEqual(parsed.data[0], shopify.columns);
  assert.equal(parsed.data.length, 16);
});

test('switching export format reuses records; slug handles are URL-safe and unique', () => {
  assert.equal(slugify('Panadol 500mg Tablets (Pack of 10)'), 'panadol-500mg-tablets-pack-of-10');
  assert.equal(slugify('Café & Co. — Vitamin D3+'), 'cafe-and-co-vitamin-d3');
  assert.equal(slugify('!!!'), 'item');
  const priced = applyPricing(buildNormalizedRows([['SKU', 'Product', 'Price'], ['A', 'Panadol 500mg', '100'], ['B', 'Panadol 500mg', '200'], ['C', 'Panadol-500mg', '300']], 0, { sku: 0, name: 1, price: 2, category: null, stock: null, barcode: null, description: null }, true, {}).rows, rules({}), {});
  const records = buildUpdateResult(priced, null).records;
  const shopify = buildExportTable(records, 'shopify', '');
  assert.deepEqual(shopify.objects.map((row) => row.Handle), ['panadol-500mg', 'panadol-500mg-2', 'panadol-500mg-3']);
  assert.equal(shopify.objects[0].Vendor, 'My Store');
  // Blank stock exports as 0.
  assert.equal(shopify.objects[0]['Variant Inventory Qty'], '0');
});

test('normalized SKU strips whitespace and uppercases', () => {
  assert.equal(normalizeSku(' sku-101 '), 'SKU-101');
  assert.equal(normalizeSku('ph 1001'), 'PH1001');
});

console.log(`\n${passed} checks passed.`);
