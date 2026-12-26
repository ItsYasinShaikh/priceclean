import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { InventoryData, InventoryItem, LoadedSheet, LoadedSource, SourceFormat } from '../types';
import { parsePositivePrice } from './pricing';
import { extractPdfTable, type PdfPageInput } from './pdfExtract';
import { autoDetectMapping, detectHeaderRow, isBlankRow, scoreHeaderCandidate } from './table';
import { formatBytes, makeId, trimMatrix } from './text';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export const MAX_FILE_BYTES = 25 * 1024 * 1024;

export class UserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UserError';
  }
}

function extensionOf(fileName: string): string {
  const match = /\.([^.]+)$/.exec(fileName.trim().toLowerCase());
  return match ? match[1] : '';
}

function stripBom(text: string): string {
  return text.replace(/^\uFEFF/, '');
}

/** Parse CSV text into a clean, rectangular matrix (blank lines preserved for inspection). */
export function csvTextToMatrix(text: string, label = 'CSV'): string[][] {
  const clean = stripBom(text);
  if (!clean.trim()) throw new UserError(`${label} is empty — there are no rows to read.`);
  const parsed = Papa.parse<string[]>(clean, {
    skipEmptyLines: false,
    header: false,
    dynamicTyping: false,
  });
  if (parsed.errors.length > 0 && parsed.data.length <= 1) {
    const first = parsed.errors[0];
    throw new UserError(`We couldn't read ${label}: ${first.message} (row ${(first.row ?? 0) + 1}). Check for unbalanced quotes and try again.`);
  }
  const rows = trimMatrix(parsed.data.map((row) => (Array.isArray(row) ? row.map((cell) => (cell == null ? '' : String(cell))) : [])));
  if (rows.length === 0) throw new UserError(`${label} is empty — there are no rows to read.`);
  return rows;
}

/** Convert every sheet in a workbook into string matrices. */
export function workbookToSheets(workbook: XLSX.WorkBook): LoadedSheet[] {
  return workbook.SheetNames.map((name) => {
    const sheet = workbook.Sheets[name];
    const raw = sheet
      ? XLSX.utils.sheet_to_json<unknown[]>(sheet, {
          header: 1,
          raw: false,
          defval: '',
          blankrows: true,
        })
      : [];
    const rows = trimMatrix(
      raw.map((row) => (Array.isArray(row) ? row.map((cell) => (cell == null ? '' : String(cell))) : [])),
    );
    return { name, rows };
  });
}

async function readWorkbookFile(file: File): Promise<XLSX.WorkBook> {
  const buffer = await file.arrayBuffer();
  try {
    return XLSX.read(new Uint8Array(buffer), { type: 'array', cellDates: false });
  } catch {
    throw new UserError(
      `We couldn't open “${file.name}”. It may be corrupted, password-protected, or not a real Excel file. Try re-saving it as .xlsx or .csv.`,
    );
  }
}

async function extractPdfRows(
  file: File,
): Promise<{ rows: string[][]; pageCount: number; columnCount: number; warnings: string[] }> {
  let pdf: pdfjsLib.PDFDocumentProxy;
  const buffer = await file.arrayBuffer();
  try {
    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
    pdf = await loadingTask.promise;
  } catch (error) {
    const name = (error as { name?: string } | null)?.name ?? '';
    if (name === 'PasswordException') {
      throw new UserError(`“${file.name}” is password-protected. Remove the password (or print it to a new text-based PDF) and upload again.`);
    }
    if (name === 'InvalidPDFException') {
      throw new UserError(`“${file.name}” doesn't look like a valid PDF. Try opening it in a PDF viewer and re-saving it.`);
    }
    throw new UserError(`We couldn't read “${file.name}” as a PDF. The file may be damaged or unsupported.`);
  }

  const pages: PdfPageInput[] = [];
  const warnings: string[] = [];
  let totalTextChars = 0;
  let textPages = 0;

  try {
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const items: PdfPageInput['items'] = [];
      for (const raw of content.items) {
        if (!('str' in raw)) continue;
        const textItem = raw as { str: string; transform: number[]; width: number; height: number };
        const str = String(textItem.str ?? '');
        const fontSize = Math.hypot(textItem.transform[2] ?? 0, textItem.transform[3] ?? 0) || textItem.height || 10;
        if (str.trim() === '') continue;
        totalTextChars += str.trim().length;
        items.push({
          str,
          x: textItem.transform[4] ?? 0,
          y: textItem.transform[5] ?? 0,
          width: Math.max(textItem.width ?? 0, 0),
          height: textItem.height || fontSize,
          fontSize,
        });
      }
      if (items.length > 0) {
        textPages += 1;
        const viewport = page.getViewport({ scale: 1 });
        pages.push({ width: viewport.width, height: viewport.height, items });
      }
      page.cleanup();
    }
  } catch (error) {
    if (error instanceof UserError) throw error;
    throw new UserError(`We couldn't extract text from “${file.name}”. The PDF may be damaged or use unsupported fonts.`);
  } finally {
    await pdf.destroy().catch(() => undefined);
  }

  if (totalTextChars === 0) {
    throw new UserError(
      `“${file.name}” has no selectable text — it looks like a scanned image. PriceClean can't OCR images. Export a text-based PDF from Excel/Word, or use the “Paste WhatsApp Text” tab instead.`,
    );
  }
  if (textPages < pdf.numPages) {
    warnings.push(`${pdf.numPages - textPages} page(s) had no selectable text and were skipped — they may be scanned images.`);
  }

  const extracted = extractPdfTable(pages);
  const rows = trimMatrix(extracted.rows);
  if (rows.length === 0) {
    throw new UserError(`We found selectable text in “${file.name}” but couldn't arrange it into rows. Try pasting the list as text instead.`);
  }
  const columnCount = Math.max(0, ...rows.map((row) => row.length));
  if (columnCount < 2) {
    warnings.push(
      'Only one text column could be detected in this PDF. If it is a table, the columns may have merged — export it as CSV or Excel for a cleaner import, or check the header row and mapping.',
    );
  }
  return { rows, pageCount: pdf.numPages, columnCount, warnings };
}

/** Read the primary supplier file (.xlsx, .xls, .csv or text-based .pdf) entirely in the browser. */
export async function readSupplierFile(file: File): Promise<LoadedSource> {
  if (file.size > MAX_FILE_BYTES) {
    throw new UserError(`“${file.name}” is ${formatBytes(file.size)}. Files up to 25 MB are supported — split the list or remove embedded images.`);
  }
  const ext = extensionOf(file.name);
  const base = {
    id: makeId('src'),
    kind: 'file' as const,
    label: file.name,
    sizeLabel: formatBytes(file.size),
  };

  if (ext === 'csv') {
    const text = stripBom(await file.text());
    const rows = csvTextToMatrix(text, `“${file.name}”`);
    return {
      ...base,
      format: 'csv' as SourceFormat,
      sheets: [{ name: 'CSV', rows }],
      activeSheet: 0,
    };
  }

  if (ext === 'xlsx' || ext === 'xls') {
    const workbook = await readWorkbookFile(file);
    const sheets = workbookToSheets(workbook);
    if (sheets.length === 0) throw new UserError(`“${file.name}” has no worksheets.`);
    if (sheets.every((sheet) => sheet.rows.length === 0)) {
      throw new UserError(`“${file.name}” doesn't contain any data in its worksheets.`);
    }
    return {
      ...base,
      format: ext as SourceFormat,
      sheets,
      activeSheet: 0,
      warnings:
        sheets.length > 1
          ? [`This workbook has ${sheets.length} sheets — check that “${sheets[0].name}” is the one you want, or switch sheets below.`]
          : undefined,
    };
  }

  if (ext === 'pdf') {
    const extracted = await extractPdfRows(file);
    return {
      ...base,
      format: 'pdf' as SourceFormat,
      sheets: [{ name: `PDF · ${extracted.pageCount} page${extracted.pageCount === 1 ? '' : 's'}`, rows: extracted.rows }],
      activeSheet: 0,
      pageCount: extracted.pageCount,
      warnings: extracted.warnings,
      note:
        extracted.columnCount >= 2
          ? `Text extracted locally into ${extracted.columnCount} columns across ${extracted.pageCount} page${extracted.pageCount === 1 ? '' : 's'}. Check the header row and column mapping — PDF layouts vary between suppliers.`
          : `Text extracted locally, but only one column was detected across ${extracted.pageCount} page${extracted.pageCount === 1 ? '' : 's'}. Check the cleaned preview carefully — PDF layouts vary between suppliers.`,
    };
  }

  throw new UserError(
    `“${file.name}” isn't a supported file type${ext ? ` (.${ext})` : ''}. Upload .xlsx, .xls, .csv or a text-based .pdf — or paste the list as text.`,
  );
}

/**
 * Best header candidate for an existing store inventory. Unlike a supplier sheet,
 * store exports can begin with a header on row 1 or carry a few preamble rows.
 */
function detectInventoryHeader(rows: string[][]): number {
  let bestIndex = -1;
  let bestScore = 0;
  const limit = Math.min(rows.length, 20);
  for (let i = 0; i < limit; i += 1) {
    const mapping = autoDetectMapping(rows[i] ?? []);
    if (mapping.name === null || mapping.price === null) continue;
    const score = scoreHeaderCandidate(rows[i] ?? []);
    if (score > bestScore) {
      bestScore = score;
      bestIndex = i;
    }
  }
  return bestIndex;
}

/** Read an existing store inventory CSV/XLSX for Update Mode. Entirely local. */
export async function readInventoryFile(file: File): Promise<InventoryData> {
  if (file.size > MAX_FILE_BYTES) {
    throw new UserError(`“${file.name}” is ${formatBytes(file.size)}. Inventory files up to 25 MB are supported.`);
  }
  const ext = extensionOf(file.name);
  let rows: string[][];

  if (ext === 'csv') {
    rows = csvTextToMatrix(stripBom(await file.text()), `“${file.name}”`);
  } else if (ext === 'xlsx' || ext === 'xls') {
    const workbook = await readWorkbookFile(file);
    const sheets = workbookToSheets(workbook);
    const firstWithData = sheets.find((sheet) => sheet.rows.length > 0);
    if (!firstWithData) throw new UserError(`“${file.name}” doesn't contain any data.`);
    rows = firstWithData.rows;
  } else {
    throw new UserError(`Upload your existing store inventory as .csv, .xlsx or .xls (not “${file.name}”).`);
  }

  if (rows.length === 0) throw new UserError(`“${file.name}” is empty.`);
  const headerIndex = detectInventoryHeader(rows);
  if (headerIndex === -1) {
    throw new UserError(
      `Couldn't find Product Name and Price columns in “${file.name}”. Use a store export with headers like “Title / Variant Price” (Shopify), “Name / Regular price” (WooCommerce), or “Product Name / New Price”.`,
    );
  }

  const header = rows[headerIndex] ?? [];
  const mapping = autoDetectMapping(header);
  const nameCol = mapping.name as number;
  const priceCol = mapping.price as number;

  const items: InventoryItem[] = [];
  let ignoredRows = 0;
  let totalRows = 0;

  for (let r = headerIndex + 1; r < rows.length; r += 1) {
    const cells = rows[r] ?? [];
    if (isBlankRow(cells)) continue;
    totalRows += 1;
    const cell = (col: number | null) => (col === null ? '' : String(cells[col] ?? '').trim());
    const name = cell(nameCol);
    const price = parsePositivePrice(cell(priceCol));
    if (!name || price === null) {
      ignoredRows += 1;
      continue;
    }
    items.push({
      id: makeId('inv'),
      sku: cell(mapping.sku),
      name,
      category: cell(mapping.category),
      stock: cell(mapping.stock),
      barcode: cell(mapping.barcode),
      description: cell(mapping.description),
      price,
    });
  }

  if (items.length === 0) {
    throw new UserError(
      `No usable rows found in “${file.name}”. Every inventory item needs a product name and a positive price.`,
    );
  }

  const warnings: string[] = [];
  if (ignoredRows > 0) {
    warnings.push(`${ignoredRows} row${ignoredRows === 1 ? '' : 's'} without a product name or valid positive price ${ignoredRows === 1 ? 'was' : 'were'} ignored.`);
  }

  return { fileName: file.name, items, totalRows, ignoredRows, warnings };
}

/** Used by Step 2 to pick a sensible starting header row. */
export function suggestHeaderRow(rows: string[][]): number {
  return rows.length > 0 ? detectHeaderRow(rows) : 0;
}
