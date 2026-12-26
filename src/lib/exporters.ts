import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import type {
  ExportFormat,
  ExportRecord,
  ExportScope,
  ExportTable,
  InventoryData,
  InventoryItem,
  MatchResult,
  PricedRow,
  UpdateResult,
} from '../types';
import { formatMoney, roundTo2, withSkuAffixes } from './pricing';
import { isRowExportable } from './table';
import { normalizeName, normalizeSku, normalizeStock, slugify, todayStamp } from './text';

function clean(value: string): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

type SkuAffix = { prefix: string; suffix: string };

function supplierRecord(
  row: PricedRow,
  status: ExportRecord['status'],
  oldPrice: number | null,
  affix: SkuAffix,
): ExportRecord {
  return {
    origin: 'supplier',
    status,
    sku: withSkuAffixes(clean(row.sku), affix),
    name: clean(row.name),
    category: clean(row.category),
    stock: clean(row.stock),
    barcode: clean(row.barcode),
    description: clean(row.description),
    oldPrice,
    newPrice: row.finalPrice as number,
    supplierRowId: row.id,
  };
}

function existingRecord(item: InventoryItem, nextPrice: number, status: ExportRecord['status']): ExportRecord {
  return {
    origin: 'existing',
    status,
    sku: clean(item.sku),
    name: clean(item.name),
    category: clean(item.category),
    stock: clean(item.stock),
    barcode: clean(item.barcode),
    description: clean(item.description),
    oldPrice: item.price,
    newPrice: nextPrice,
  };
}

/**
 * Build the preview + export records.
 * - Without an inventory: one record per exportable supplier row (status "supplier").
 * - With an inventory: existing items stay in place and only their price changes when matched;
 *   matched supplier rows don't duplicate, and unmatched valid supplier rows are appended as "new".
 */
export function buildUpdateResult(
  pricedRows: PricedRow[],
  inventory: InventoryData | null,
  affix: SkuAffix = { prefix: '', suffix: '' },
): UpdateResult {
  if (!inventory) {
    const records: ExportRecord[] = [];
    for (const row of pricedRows) {
      if (!isRowExportable(row)) continue;
      records.push(supplierRecord(row, 'supplier', row.basePrice, affix));
    }
    return {
      active: false,
      records,
      matchByRowId: {},
      updatedCount: 0,
      unchangedCount: 0,
      newCount: 0,
      retainedCount: 0,
      matchedCount: 0,
    };
  }

  const bySku = new Map<string, InventoryItem>();
  const byName = new Map<string, InventoryItem>();
  for (const item of inventory.items) {
    const skuKey = normalizeSku(item.sku);
    const nameKey = normalizeName(item.name);
    if (skuKey && !bySku.has(skuKey)) bySku.set(skuKey, item);
    if (nameKey && !byName.has(nameKey)) byName.set(nameKey, item);
  }

  const claimed = new Set<string>();
  const nextPriceByExistingId = new Map<string, number>();
  const matchByRowId: Record<string, MatchResult> = {};
  const newRecords: ExportRecord[] = [];

  for (const row of pricedRows) {
    if (!isRowExportable(row)) continue;
    const skuKey = normalizeSku(row.sku);
    const nameKey = normalizeName(row.name);

    let match: InventoryItem | null = null;
    let matchBy: 'sku' | 'name' | null = null;

    const skuCandidate = skuKey ? bySku.get(skuKey) : undefined;
    if (skuCandidate && !claimed.has(skuCandidate.id)) {
      match = skuCandidate;
      matchBy = 'sku';
    } else {
      const nameCandidate = nameKey ? byName.get(nameKey) : undefined;
      if (nameCandidate && !claimed.has(nameCandidate.id)) {
        match = nameCandidate;
        matchBy = 'name';
      }
    }

    const finalPrice = row.finalPrice as number;
    if (match) {
      claimed.add(match.id);
      nextPriceByExistingId.set(match.id, finalPrice);
      const changed = roundTo2(match.price) !== roundTo2(finalPrice);
      matchByRowId[row.id] = {
        status: changed ? 'updated' : 'unchanged',
        existingId: match.id,
        oldPrice: match.price,
        matchBy,
      };
    } else {
      matchByRowId[row.id] = { status: 'new', existingId: null, oldPrice: null, matchBy: null };
      newRecords.push(supplierRecord(row, 'new', row.basePrice, affix));
    }
  }

  const existingRecords: ExportRecord[] = inventory.items.map((item) => {
    const nextPrice = nextPriceByExistingId.get(item.id);
    if (nextPrice === undefined) return existingRecord(item, item.price, 'retained');
    const status: ExportRecord['status'] = roundTo2(item.price) === roundTo2(nextPrice) ? 'unchanged' : 'updated';
    return existingRecord(item, nextPrice, status);
  });

  const records = [...existingRecords, ...newRecords];
  const updatedCount = existingRecords.filter((record) => record.status === 'updated').length;
  const unchangedCount = existingRecords.filter((record) => record.status === 'unchanged').length;
  const retainedCount = existingRecords.filter((record) => record.status === 'retained').length;

  return {
    active: true,
    records,
    matchByRowId,
    updatedCount,
    unchangedCount,
    newCount: newRecords.length,
    retainedCount,
    matchedCount: claimed.size,
  };
}

export interface ExportFormatInfo {
  id: ExportFormat;
  label: string;
  shortLabel: string;
  platform: string;
  description: string;
  columnCount: number;
}

export const EXPORT_FORMATS: ExportFormatInfo[] = [
  {
    id: 'shopify',
    label: 'Shopify CSV',
    shortLabel: 'Shopify',
    platform: 'Products import',
    description: 'Handle, Title, Vendor, Type, Tags, Published, Variant SKU, Variant Inventory Qty, Variant Price, Status.',
    columnCount: 10,
  },
  {
    id: 'woocommerce',
    label: 'WooCommerce CSV',
    shortLabel: 'WooCommerce',
    platform: 'Products import',
    description: 'Type, SKU, Name, Published, Regular price, Stock, Categories.',
    columnCount: 7,
  },
  {
    id: 'daraz',
    label: 'Daraz / Generic POS CSV',
    shortLabel: 'Daraz / POS',
    platform: 'Universal price list',
    description: 'SKU, Product Name, Old Price, New Price, Category, Stock, Barcode.',
    columnCount: 7,
  },
];

export function formatInfo(format: ExportFormat): ExportFormatInfo {
  return EXPORT_FORMATS.find((entry) => entry.id === format) ?? EXPORT_FORMATS[0];
}

/** Build the exact target-schema table for the selected records. */
export function buildExportTable(records: ExportRecord[], format: ExportFormat, vendor: string): ExportTable {
  const vendorName = clean(vendor) || 'My Store';
  const columns: string[] = [];
  const rows: string[][] = [];
  const objects: Record<string, string>[] = [];
  const usedHandles = new Set<string>();

  const push = (values: Record<string, string>, cols: string[]) => {
    const row = cols.map((col) => values[col] ?? '');
    rows.push(row);
    objects.push(values);
  };

  if (format === 'shopify') {
    columns.push(
      'Handle',
      'Title',
      'Vendor',
      'Type',
      'Tags',
      'Published',
      'Variant SKU',
      'Variant Inventory Qty',
      'Variant Price',
      'Status',
    );
    for (const record of records) {
      const base = slugify(record.name);
      let handle = base;
      let suffix = 2;
      while (usedHandles.has(handle)) {
        handle = `${base}-${suffix}`;
        suffix += 1;
      }
      usedHandles.add(handle);
      const category = clean(record.category);
      push(
        {
          Handle: handle,
          Title: clean(record.name),
          Vendor: vendorName,
          Type: category,
          Tags: category,
          Published: 'TRUE',
          'Variant SKU': clean(record.sku),
          'Variant Inventory Qty': normalizeStock(record.stock),
          'Variant Price': formatMoney(record.newPrice),
          Status: 'active',
        },
        columns,
      );
    }
    return { columns, rows, objects };
  }

  if (format === 'woocommerce') {
    columns.push('Type', 'SKU', 'Name', 'Published', 'Regular price', 'Stock', 'Categories');
    for (const record of records) {
      push(
        {
          Type: 'simple',
          SKU: clean(record.sku),
          Name: clean(record.name),
          Published: '1',
          'Regular price': formatMoney(record.newPrice),
          Stock: normalizeStock(record.stock),
          Categories: clean(record.category),
        },
        columns,
      );
    }
    return { columns, rows, objects };
  }

  columns.push('SKU', 'Product Name', 'Old Price', 'New Price', 'Category', 'Stock', 'Barcode');
  for (const record of records) {
    push(
      {
        SKU: clean(record.sku),
        'Product Name': clean(record.name),
        'Old Price': record.oldPrice !== null ? formatMoney(record.oldPrice) : '',
        'New Price': formatMoney(record.newPrice),
        Category: clean(record.category),
        Stock: normalizeStock(record.stock),
        Barcode: clean(record.barcode),
      },
      columns,
    );
  }
  return { columns, rows, objects };
}

export function tableToCsv(table: ExportTable): string {
  return Papa.unparse({ fields: table.columns, data: table.rows }, { newline: '\n' });
}

export function tableToXlsx(table: ExportTable): Uint8Array {
  const sheet = XLSX.utils.aoa_to_sheet([table.columns, ...table.rows]);
  sheet['!cols'] = table.columns.map((col, index) => {
    const longest = table.rows.reduce((max, row) => Math.max(max, String(row[index] ?? '').length), col.length);
    return { wch: Math.min(Math.max(longest + 2, 10), 48) };
  });
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'PriceClean Export');
  const out = XLSX.write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new Uint8Array(out);
}

export function recordsForScope(records: ExportRecord[], scope: ExportScope): ExportRecord[] {
  return scope === 'test' ? records.slice(0, 25) : records;
}

export function exportFileBaseName(format: ExportFormat, scope: ExportScope): string {
  return `priceclean-${format}-${scope === 'test' ? 'test-25' : 'full'}-${todayStamp()}`;
}

function triggerDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export type ExportFileKind = 'csv' | 'xlsx';

export function downloadExport(table: ExportTable, format: ExportFormat, scope: ExportScope, kind: ExportFileKind): string {
  const base = exportFileBaseName(format, scope);
  if (kind === 'xlsx') {
    const bytes = tableToXlsx(table);
    const blob = new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const name = `${base}.xlsx`;
    triggerDownload(blob, name);
    return name;
  }
  // UTF-8 BOM keeps Excel happy while remaining valid UTF-8 for Shopify / WooCommerce importers.
  const csv = `\uFEFF${tableToCsv(table)}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const name = `${base}.csv`;
  triggerDownload(blob, name);
  return name;
}
