import {
  ArrowLeft,
  Check,
  Download,
  FileSpreadsheet,
  Globe,
  LockKeyhole,
  ShoppingBag,
  Store,
} from 'lucide-react';
import type { ExportFormat, ExportRecord, ExportScope, ExportTable } from '../types';
import {
  EXPORT_FORMATS,
  exportFileBaseName,
  formatInfo,
  type ExportFileKind,
} from '../lib/exporters';
import { Notice, SectionHeading } from './ui';

interface Step4Props {
  /** Every export-ready record (all rows). */
  records: ExportRecord[];
  /** Records selected by the current export scope (first 25 or all). */
  scopeRecords: ExportRecord[];
  table: ExportTable;
  format: ExportFormat;
  onFormatChange: (format: ExportFormat) => void;
  scope: ExportScope;
  onScopeChange: (scope: ExportScope) => void;
  vendor: string;
  onVendorChange: (value: string) => void;
  updateActive: boolean;
  onDownload: (kind: ExportFileKind) => void;
  onBack: () => void;
}

const FORMAT_ICONS = {
  shopify: ShoppingBag,
  woocommerce: Store,
  daraz: Globe,
} as const;

const PREVIEW_ROW_LIMIT = 200;

const NUMERIC_COLUMNS: Record<ExportFormat, string[]> = {
  shopify: ['Variant Inventory Qty', 'Variant Price'],
  woocommerce: ['Regular price', 'Stock'],
  daraz: ['Old Price', 'New Price', 'Stock'],
};

const MONO_COLUMNS = new Set(['Handle', 'SKU', 'Variant SKU', 'Barcode']);

const PRIMARY_COLUMNS = new Set(['Title', 'Name', 'Product Name']);

export function Step4Export({
  records,
  scopeRecords,
  table,
  format,
  onFormatChange,
  scope,
  onScopeChange,
  vendor,
  onVendorChange,
  updateActive,
  onDownload,
  onBack,
}: Step4Props) {
  const info = formatInfo(format);
  const totalRows = records.length;
  const testCount = Math.min(25, totalRows);
  const selectedCount = scopeRecords.length;
  const previewRows = table.rows.slice(0, PREVIEW_ROW_LIMIT);
  const numericCols = new Set(NUMERIC_COLUMNS[format]);
  const fileNameBase = exportFileBaseName(format, scope);
  const noRecords = selectedCount === 0;

  const scopeCounts = scopeRecords.reduce(
    (acc, record) => {
      if (record.status === 'updated') acc.updated += 1;
      else if (record.status === 'new') acc.newItems += 1;
      else if (record.status === 'unchanged') acc.unchanged += 1;
      else if (record.status === 'retained') acc.retained += 1;
      else acc.supplier += 1;
      return acc;
    },
    { updated: 0, newItems: 0, unchanged: 0, retained: 0, supplier: 0 },
  );

  return (
    <div className="space-y-5">
      <SectionHeading
        step="Step 04 · Export"
        title="Store-ready CSV, exactly as your platform expects."
        description={
          updateActive
            ? 'This export is your full updated inventory: matched store items with only their prices changed, items not in the supplier list kept as-is, and new supplier items appended.'
            : 'Pick a target format, test with 25 rows first, then export the full file. Everything is generated in this browser tab and downloaded straight to your device.'
        }
      />

      {noRecords ? (
        <Notice tone="warning" role="status">
          There are no export-ready rows yet. Go back to Step 3 and fix the flagged prices or add a manual New Price to
          at least one row.
        </Notice>
      ) : null}

      <div className="card space-y-5 p-4 sm:p-5">
        <div>
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="eyebrow">1 · Target format</p>
              <h3 className="mt-1 font-display text-[22px] font-semibold tracking-tight text-ink">
                Pick where this file is going.
              </h3>
            </div>
            <span className="badge-neutral">Exact column names &amp; order</span>
          </div>

          <div className="grid gap-3 lg:grid-cols-3" role="radiogroup" aria-label="Export format">
            {EXPORT_FORMATS.map((option) => {
              const selected = format === option.id;
              const Icon = FORMAT_ICONS[option.id];
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onFormatChange(option.id)}
                  className={`relative flex flex-col rounded-xl border p-4 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pine-600 focus-visible:ring-offset-2 ${
                    selected
                      ? 'border-pine-700 bg-pine-50'
                      : 'border-line bg-white hover:border-pine-300 hover:bg-[#FCFBF8]'
                  }`}
                >
                  <div className="flex w-full items-start justify-between gap-3">
                    <span
                      className={`flex h-10 w-10 items-center justify-center rounded-lg border ${
                        selected ? 'border-pine-700 bg-pine-700 text-white' : 'border-line bg-paper text-ink-soft'
                      }`}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span
                      aria-hidden="true"
                      className={`flex h-5 w-5 items-center justify-center rounded-full border transition-colors duration-150 ${
                        selected ? 'border-pine-700 bg-pine-700 text-white' : 'border-line-strong bg-white'
                      }`}
                    >
                      {selected ? <Check className="h-3 w-3" strokeWidth={2.75} /> : null}
                    </span>
                  </div>
                  <p className="mt-3 text-[15px] font-extrabold text-ink">{option.label}</p>
                  <p className="mt-0.5 text-[11.5px] font-bold text-pine-700">
                    {option.platform} · <span className="num">{option.columnCount}</span> columns
                  </p>
                  <p className="mt-2 text-[11.5px] leading-relaxed text-ink-muted">{option.description}</p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="h-px bg-line" aria-hidden="true" />

        <div className="grid gap-5 lg:grid-cols-12 lg:gap-6">
          <div className="space-y-4 lg:col-span-7">
            <div>
              <p className="eyebrow">2 · Export options</p>
              <h3 className="mt-1 font-display text-[22px] font-semibold tracking-tight text-ink">
                Test import or full file?
              </h3>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2" role="radiogroup" aria-label="Rows to export">
              <button
                type="button"
                role="radio"
                aria-checked={scope === 'test'}
                disabled={totalRows === 0}
                onClick={() => onScopeChange('test')}
                className={`rounded-lg border p-3.5 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pine-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${
                  scope === 'test'
                    ? 'border-pine-700 bg-pine-50'
                    : 'border-line bg-white hover:border-pine-300'
                }`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-extrabold text-ink">First 25 rows (Test Import)</span>
                  <span
                    aria-hidden="true"
                    className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border ${
                      scope === 'test' ? 'border-pine-700 bg-pine-700 text-white' : 'border-line-strong bg-white'
                    }`}
                  >
                    {scope === 'test' ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : null}
                  </span>
                </span>
                <span className="mt-1.5 block text-[11.5px] leading-relaxed text-ink-muted">
                  {totalRows <= 25 && totalRows > 0
                    ? `Your whole file is ${totalRows} row${totalRows === 1 ? '' : 's'}, so this is the complete export.`
                    : `Validate the format with the first ${testCount} row${testCount === 1 ? '' : 's'} before uploading everything.`}
                </span>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={scope === 'full'}
                disabled={totalRows === 0}
                onClick={() => onScopeChange('full')}
                className={`rounded-lg border p-3.5 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pine-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${
                  scope === 'full'
                    ? 'border-pine-700 bg-pine-50'
                    : 'border-line bg-white hover:border-pine-300'
                }`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-extrabold text-ink">Full File</span>
                  <span
                    aria-hidden="true"
                    className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border ${
                      scope === 'full' ? 'border-pine-700 bg-pine-700 text-white' : 'border-line-strong bg-white'
                    }`}
                  >
                    {scope === 'full' ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : null}
                  </span>
                </span>
                <span className="mt-1.5 block text-[11.5px] leading-relaxed text-ink-muted">
                  Export all {totalRows.toLocaleString()} cleaned row{totalRows === 1 ? '' : 's'} in one file
                  {updateActive ? ', including unchanged and retained store items.' : '.'}
                </span>
              </button>
            </div>

            {format === 'shopify' ? (
              <div>
                <label htmlFor="vendor-name" className="label">
                  Vendor / store name
                </label>
                <input
                  id="vendor-name"
                  type="text"
                  className="field mt-1.5 max-w-md bg-white"
                  value={vendor}
                  maxLength={60}
                  placeholder="My Store"
                  onChange={(event) => onVendorChange(event.target.value)}
                />
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-muted">
                  Written to the Shopify <span className="font-mono">Vendor</span> column. Defaults to “My Store” if
                  left blank.
                </p>
              </div>
            ) : null}

            <div className="rounded-lg border border-line bg-[#FAF9F5] px-3.5 py-3">
              <p className="text-xs font-bold text-ink-soft">What gets exported</p>
              <ul className="mt-2 space-y-1.5 text-[12px] font-medium leading-relaxed text-ink-soft">
                <li className="flex gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-pine-600" aria-hidden="true" />
                  {info.label}: <span className="font-mono text-[11px] text-ink-muted">{table.columns.join(' · ')}</span>
                </li>
                <li className="flex gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-pine-600" aria-hidden="true" />
                  {updateActive
                    ? 'Only prices change for matched store items. Existing SKUs, names, stock and categories stay untouched; new items carry the full supplier data.'
                    : 'Prices use your bulk rule plus any inline manual overrides. Stock becomes 0 if it is blank or non-numeric.'}
                </li>
                <li className="flex gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-pine-600" aria-hidden="true" />
                  {format === 'shopify'
                    ? 'URL-safe handles are generated from each title, with -2, -3… suffixes if two titles collide.'
                    : format === 'woocommerce'
                      ? 'Products export as simple items with Published = 1 and prices in Regular price.'
                      : 'Old Price is the baseline (store price when matched), New Price is the final price, and Barcode is included.'}
                </li>
              </ul>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="flex h-full flex-col rounded-xl border border-pine-800 bg-pine-900 p-4 text-white sm:p-5">
              <p className="text-[11px] font-bold text-pine-200">Ready to download</p>
              <h3 className="mt-1.5 font-display text-[24px] font-semibold leading-tight tracking-[-0.02em] text-white">
                {info.label}
              </h3>
              <p className="mt-1 break-all font-mono text-[11px] text-pine-100/80">{fileNameBase}.csv</p>

              <div className="mt-4 grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-white/10 bg-pine-800/70 px-3 py-2.5">
                  <p className="text-[10.5px] font-bold text-pine-200">Rows in file</p>
                  <p className="num mt-1 text-2xl font-bold leading-none text-white">{selectedCount.toLocaleString()}</p>
                </div>
                <div className="rounded-lg border border-white/10 bg-pine-800/70 px-3 py-2.5">
                  <p className="text-[10.5px] font-bold text-pine-200">Columns</p>
                  <p className="num mt-1 text-2xl font-bold leading-none text-white">{table.columns.length}</p>
                </div>
              </div>

              {updateActive ? (
                <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px] font-bold">
                  <span className="rounded-md bg-white/10 px-2 py-1 text-pine-50">
                    <span className="num">{scopeCounts.updated}</span> updated
                  </span>
                  <span className="rounded-md bg-white/10 px-2 py-1 text-pine-50">
                    <span className="num">{scopeCounts.unchanged}</span> unchanged
                  </span>
                  <span className="rounded-md bg-pine-300/20 px-2 py-1 text-pine-100">
                    <span className="num">{scopeCounts.newItems}</span> new
                  </span>
                  <span className="rounded-md bg-white/10 px-2 py-1 text-pine-50">
                    <span className="num">{scopeCounts.retained}</span> kept
                  </span>
                  {scope === 'test' && totalRows > selectedCount ? (
                    <span className="rounded-md px-2 py-1 text-pine-200/80">
                      first <span className="num">{selectedCount}</span> of <span className="num">{totalRows}</span> rows
                    </span>
                  ) : null}
                </div>
              ) : (
                <p className="mt-2.5 text-[11.5px] font-medium leading-relaxed text-pine-100/85">
                  {scope === 'test' && totalRows > selectedCount ? (
                    <>
                      Test batch: first <span className="num">{selectedCount}</span> of{' '}
                      <span className="num">{totalRows.toLocaleString()}</span> rows. Switch to Full File when you are
                      happy.
                    </>
                  ) : (
                    <>
                      Full file: all <span className="num">{totalRows.toLocaleString()}</span> rows, ready for import.
                    </>
                  )}
                </p>
              )}

              <div className="mt-4 space-y-2">
                <button
                  type="button"
                  disabled={noRecords}
                  onClick={() => onDownload('csv')}
                  className="btn w-full bg-white px-4 py-3 text-pine-900 hover:bg-pine-50 focus-visible:ring-offset-pine-900 disabled:cursor-not-allowed disabled:bg-white/60"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>
                    Download CSV · <span className="num">{selectedCount.toLocaleString()}</span> row
                    {selectedCount === 1 ? '' : 's'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={noRecords}
                  onClick={() => onDownload('xlsx')}
                  className="btn w-full border border-white/25 bg-pine-800/50 px-4 py-2.5 text-pine-50 hover:border-white/40 hover:bg-pine-800 focus-visible:ring-offset-pine-900 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                  Download .xlsx
                </button>
              </div>

              <p className="mt-3.5 flex items-start gap-1.5 text-[11px] leading-relaxed text-pine-100/75">
                <LockKeyhole className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Generated in this tab. UTF-8 CSV (with BOM for Excel) · no upload, no email, no tracking.
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="card overflow-hidden">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-4 sm:p-5">
          <div>
            <p className="eyebrow">3 · Preview</p>
            <h3 className="mt-1 font-display text-[22px] font-semibold tracking-[-0.02em] text-ink">Export preview</h3>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-ink-muted">
              Every cell below matches the downloaded file for <strong className="font-bold text-ink-soft">{info.label}</strong>{' '}
              · {scope === 'test' ? 'Test Import batch' : 'Full File'}. Scroll sideways to see all columns.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <span className="badge-green">
              <span className="num">{table.columns.length}</span> columns
            </span>
            <span className="badge-neutral">
              <span className="num">{selectedCount.toLocaleString()}</span> row{selectedCount === 1 ? '' : 's'}
            </span>
          </div>
        </div>

        {table.rows.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <p className="text-sm font-bold text-ink">Nothing to preview yet.</p>
            <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-ink-muted">
              Fix at least one flagged price in Step 3 (or type a manual New Price), then come back here to download
              your store-ready file.
            </p>
          </div>
        ) : (
          <>
            <div className="scroll-slim max-h-[540px] overflow-auto">
              <table
                className="data-table"
                style={{ minWidth: format === 'shopify' ? 1280 : format === 'woocommerce' ? 850 : 930 }}
              >
                <thead>
                  <tr>
                    {table.columns.map((column) => (
                      <th key={column} className={numericCols.has(column) ? 'text-right' : undefined}>
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {previewRows.map((row, rowIndex) => (
                    <tr key={rowIndex} className={rowIndex % 2 === 1 ? 'bg-[#FCFBF8]' : undefined}>
                      {row.map((cell, colIndex) => {
                        const column = table.columns[colIndex];
                        const numeric = numericCols.has(column);
                        const mono = MONO_COLUMNS.has(column);
                        const primary = PRIMARY_COLUMNS.has(column);
                        return (
                          <td
                            key={column}
                            className={`${numeric ? 'num whitespace-nowrap text-right font-bold text-ink' : ''} ${
                              mono ? 'whitespace-nowrap font-mono text-[12px] text-pine-800' : ''
                            } ${primary ? 'min-w-[220px] max-w-[320px] font-semibold text-ink' : ''} ${
                              !numeric && !primary ? 'text-ink-soft' : ''
                            } ${column === 'Status' || column === 'Published' ? 'whitespace-nowrap text-[12px] font-semibold' : ''}`}
                          >
                            {cell || <span className="text-ink-muted/55">—</span>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line bg-[#FAF9F5] px-4 py-2.5 text-[11.5px] font-medium text-ink-muted sm:px-5">
              <span>
                {table.rows.length > PREVIEW_ROW_LIMIT ? (
                  <>
                    Previewing the first {PREVIEW_ROW_LIMIT} of{' '}
                    <span className="num">{table.rows.length.toLocaleString()}</span> rows — the downloaded file contains
                    all <span className="num">{table.rows.length.toLocaleString()}</span>.
                  </>
                ) : (
                  <>
                    Showing all <span className="num">{table.rows.length.toLocaleString()}</span> row
                    {table.rows.length === 1 ? '' : 's'} in this export.
                  </>
                )}{' '}
                Empty cells appear as — here and export as blank.
              </span>
              <span className="inline-flex items-center gap-1.5">
                <LockKeyhole className="h-3.5 w-3.5 text-pine-600" aria-hidden="true" />
                Local export
              </span>
            </div>
          </>
        )}
      </div>

      <div className="flex flex-col-reverse items-stretch justify-between gap-3 sm:flex-row sm:items-center">
        <button type="button" className="btn-secondary" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Price Rules
        </button>
        <p className="text-center text-xs font-medium leading-relaxed text-ink-muted sm:text-right">
          Need a different row count?{' '}
          <button
            type="button"
            className="font-bold text-pine-700 underline decoration-pine-300 underline-offset-2 hover:text-pine-900 disabled:cursor-not-allowed disabled:opacity-50"
            disabled={totalRows === 0}
            onClick={() => onScopeChange(scope === 'test' ? 'full' : 'test')}
          >
            Switch to {scope === 'test' ? 'Full File' : 'First 25 rows (Test Import)'}
          </button>
          .
        </p>
      </div>
    </div>
  );
}

