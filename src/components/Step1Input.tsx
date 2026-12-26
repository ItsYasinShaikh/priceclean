import { useRef, useState, type DragEvent } from 'react';
import {
  ArrowRight,
  ClipboardCheck,
  ClipboardPaste,
  FileSpreadsheet,
  FileText,
  LockKeyhole,
  MessageSquareText,
  PackageOpen,
  RefreshCw,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import type { InventoryData, LoadedSource } from '../types';
import { Notice, SectionHeading, Switch } from './ui';

export type InputTab = 'upload' | 'paste';

interface Step1Props {
  source: LoadedSource | null;
  inputTab: InputTab;
  onTabChange: (tab: InputTab) => void;
  sourceLoading: boolean;
  sourceError: string | null;
  onSourceFile: (file: File) => void;
  onClearSource: () => void;
  onContinue: () => void;
  onSheetChange: (index: number) => void;
  pasteText: string;
  onPasteTextChange: (value: string) => void;
  onParsePaste: () => void;
  updateMode: boolean;
  onUpdateModeChange: (next: boolean) => void;
  inventory: InventoryData | null;
  inventoryLoading: boolean;
  inventoryError: string | null;
  onInventoryFile: (file: File) => void;
  onClearInventory: () => void;
}

function formatLabel(format: LoadedSource['format']): string {
  switch (format) {
    case 'xlsx':
      return 'XLSX';
    case 'xls':
      return 'XLS';
    case 'csv':
      return 'CSV';
    case 'pdf':
      return 'PDF';
    case 'text':
      return 'Pasted text';
    default:
      return 'Sample';
  }
}

export function Step1Input({
  source,
  inputTab,
  onTabChange,
  sourceLoading,
  sourceError,
  onSourceFile,
  onClearSource,
  onContinue,
  onSheetChange,
  pasteText,
  onPasteTextChange,
  onParsePaste,
  updateMode,
  onUpdateModeChange,
  inventory,
  inventoryLoading,
  inventoryError,
  onInventoryFile,
  onClearInventory,
}: Step1Props) {
  const sourceInputRef = useRef<HTMLInputElement>(null);
  const inventoryInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState<'source' | 'inventory' | null>(null);

  const activeSheet = source ? (source.sheets[source.activeSheet] ?? source.sheets[0]) : null;
  const rawRows = activeSheet?.rows ?? [];
  const previewRows = rawRows.slice(0, 8);
  const previewCols = Math.min(
    rawRows.reduce((max, row) => Math.max(max, row.length), 0),
    10,
  );

  const handleDrop = (event: DragEvent<HTMLDivElement>, kind: 'source' | 'inventory') => {
    event.preventDefault();
    event.stopPropagation();
    setDragging(null);
    const file = event.dataTransfer.files?.[0];
    if (!file) return;
    if (kind === 'source') onSourceFile(file);
    else onInventoryFile(file);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>, kind: 'source' | 'inventory') => {
    const related = event.relatedTarget as Node | null;
    if (!related || !event.currentTarget.contains(related)) {
      setDragging((current) => (current === kind ? null : current));
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeading
        step="Step 01 · Input"
        title="Where is your new supplier price list?"
        description="Bring in an Excel file, CSV, text-based PDF or paste a WhatsApp message. Everything is read inside this browser tab."
      />

      <div className="card p-4 sm:p-5">
        <div
          role="tablist"
          aria-label="Supplier list input method"
          className="inline-flex w-full gap-1 rounded-lg border border-line bg-paper p-1 sm:w-auto"
        >
          <button
            type="button"
            role="tab"
            id="tab-upload"
            aria-selected={inputTab === 'upload'}
            aria-controls="panel-upload"
            onClick={() => onTabChange('upload')}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-2 text-[12.5px] font-bold transition-colors sm:flex-none sm:px-4 sm:text-[13px] ${
              inputTab === 'upload'
                ? 'border-line bg-white text-ink'
                : 'border-transparent text-ink-soft hover:bg-white/70 hover:text-ink'
            }`}
          >
            <UploadCloud className="h-4 w-4 shrink-0" aria-hidden="true" />
            Upload File
          </button>
          <button
            type="button"
            role="tab"
            id="tab-paste"
            aria-selected={inputTab === 'paste'}
            aria-controls="panel-paste"
            onClick={() => onTabChange('paste')}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-2 text-[12.5px] font-bold transition-colors sm:flex-none sm:px-4 sm:text-[13px] ${
              inputTab === 'paste'
                ? 'border-line bg-white text-ink'
                : 'border-transparent text-ink-soft hover:bg-white/70 hover:text-ink'
            }`}
          >
            <MessageSquareText className="h-4 w-4 shrink-0" aria-hidden="true" />
            Paste WhatsApp Text
          </button>
        </div>

        {inputTab === 'upload' ? (
          <div id="panel-upload" role="tabpanel" aria-labelledby="tab-upload" className="mt-4">
            <input
              ref={sourceInputRef}
              type="file"
              className="sr-only"
              accept=".xlsx,.xls,.csv,.pdf"
              aria-label="Choose a supplier price list file"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) onSourceFile(file);
              }}
            />
            <div
              onDragEnter={(event) => {
                event.preventDefault();
                setDragging('source');
              }}
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = 'copy';
                if (dragging !== 'source') setDragging('source');
              }}
              onDragLeave={(event) => handleDragLeave(event, 'source')}
              onDrop={(event) => handleDrop(event, 'source')}
              className={`relative rounded-xl border border-dashed px-5 py-8 text-center transition-colors sm:py-10 ${
                dragging === 'source'
                  ? 'border-pine-500 bg-pine-50'
                  : 'border-line-strong bg-[#FAF9F5] hover:border-pine-400 hover:bg-pine-50/40'
              }`}
            >
              <button
                type="button"
                disabled={sourceLoading}
                onClick={() => sourceInputRef.current?.click()}
                className="group flex w-full flex-col items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pine-600 focus-visible:ring-offset-4 disabled:cursor-wait"
              >
                <span
                  className={`flex h-12 w-12 items-center justify-center rounded-lg border border-pine-200 bg-white text-pine-700 transition-colors ${
                    sourceLoading ? 'animate-pulse' : 'group-hover:border-pine-400 group-hover:bg-pine-50'
                  }`}
                >
                  {sourceLoading ? (
                    <RefreshCw className="h-5 w-5 animate-spin" aria-hidden="true" />
                  ) : (
                    <UploadCloud className="h-5 w-5" aria-hidden="true" />
                  )}
                </span>
                <span className="block">
                  <span className="block text-[15px] font-extrabold text-ink">
                    {sourceLoading ? 'Reading your file…' : 'Drop your supplier file here, or browse'}
                  </span>
                  <span className="mt-1.5 block text-[13px] text-ink-muted">
                    Excel <span className="font-semibold">.xlsx / .xls</span> · CSV · text-based PDF · up to 25 MB
                  </span>
                </span>
                <span className="mt-0.5 inline-flex items-center gap-1.5 rounded-md border border-line bg-white px-2.5 py-1 text-[11px] font-bold text-ink-soft">
                  <FileSpreadsheet className="h-3.5 w-3.5 text-pine-600" aria-hidden="true" />
                  Multi-sheet workbooks supported
                </span>
              </button>
            </div>
            <p className="mt-3 flex items-start gap-1.5 text-xs leading-relaxed text-ink-muted">
              <LockKeyhole className="mt-0.5 h-3.5 w-3.5 shrink-0 text-pine-600" aria-hidden="true" />
              Parsed locally in this tab — no upload happens, and it keeps working with Wi-Fi off.
            </p>
          </div>
        ) : (
          <div id="panel-paste" role="tabpanel" aria-labelledby="tab-paste" className="mt-4">
            <label htmlFor="paste-supplier-text" className="sr-only">
              Paste supplier price list text
            </label>
            <textarea
              id="paste-supplier-text"
              value={pasteText}
              onChange={(event) => onPasteTextChange(event.target.value)}
              onKeyDown={(event) => {
                if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && pasteText.trim()) {
                  event.preventDefault();
                  onParsePaste();
                }
              }}
              rows={8}
              spellCheck={false}
              placeholder={
                'Paste your supplier message here…\n\nPanadol 500mg - Rs. 1,450\nAugmentin 625: 2100\nSKU-101 Brake Pad 3500\n• Vitamin C 1000mg – 690\n\nOr paste a tab-separated table from Excel / WhatsApp.'
              }
              className="field min-h-[190px] resize-y font-mono text-[13px] leading-relaxed placeholder:font-sans placeholder:text-ink-muted/70"
            />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[11.5px] font-medium text-ink-muted">
                Bullets, bold text, tabs and pipe tables accepted · trailing price required.
              </p>
              <div className="flex items-center gap-2">
                {pasteText ? (
                  <button
                    type="button"
                    className="btn-ghost px-2.5 py-2 text-xs"
                    onClick={() => onPasteTextChange('')}
                  >
                    Clear
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!pasteText.trim()}
                  onClick={onParsePaste}
                >
                  <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                  Parse text
                </button>
              </div>
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-ink-muted">
              Deterministic pattern parsing — no AI, no guessing. Each product line needs a trailing numeric price
              (<span className="font-mono">1,450</span>, <span className="font-mono">Rs. 2,100</span>,{' '}
              <span className="font-mono">3500 PKR</span>). Lines without a price are skipped as headings or notes.
            </p>
          </div>
        )}

        {sourceError ? (
          <Notice tone="error" className="mt-4" role="alert">
            {sourceError}
          </Notice>
        ) : null}
      </div>

      {source && activeSheet ? (
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-start gap-3.5 p-4 sm:p-5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-pine-100 bg-pine-50 text-pine-700">
              {source.format === 'text' ? (
                <ClipboardPaste className="h-5 w-5" aria-hidden="true" />
              ) : source.format === 'pdf' ? (
                <FileText className="h-5 w-5" aria-hidden="true" />
              ) : (
                <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="truncate text-sm font-extrabold text-ink" title={source.label}>
                  {source.label}
                </p>
                <span className="badge-blue">{formatLabel(source.format)}</span>
                <span className="badge-green">
                  <span className="h-1.5 w-1.5 rounded-full bg-pine-500" aria-hidden="true" />
                  Active input
                </span>
              </div>
              <p className="mt-1 text-xs font-medium text-ink-muted">
                {source.sizeLabel ? `${source.sizeLabel} · ` : ''}
                {source.sheets.length > 1
                  ? `${source.sheets.length} worksheets · using “${activeSheet.name}”`
                  : `${Math.max(rawRows.length - 1, 0).toLocaleString()} rows below the first row`}
              </p>
              {source.pageCount ? <p className="mt-0.5 text-xs text-ink-muted">{source.pageCount} PDF pages processed locally.</p> : null}
            </div>
            <button type="button" className="btn-ghost px-2.5 py-2 text-xs text-ink-muted" onClick={onClearSource}>
              <X className="h-4 w-4" aria-hidden="true" />
              Remove
            </button>
          </div>

          {source.sheets.length > 1 ? (
            <div className="border-t border-line bg-[#FAF9F5] px-4 py-3.5 sm:px-5">
              <label htmlFor="step1-sheet" className="label">
                Worksheet to use
              </label>
              <select
                id="step1-sheet"
                value={source.activeSheet}
                onChange={(event) => onSheetChange(Number(event.target.value))}
                className="field mt-1.5 max-w-xl bg-white"
              >
                {source.sheets.map((sheet, index) => (
                  <option key={`${sheet.name}-${index}`} value={index}>
                    {sheet.name} — {sheet.rows.length.toLocaleString()} row{sheet.rows.length === 1 ? '' : 's'}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-xs text-ink-muted">Switching sheets re-detects the header and column mapping.</p>
            </div>
          ) : null}

          {source.warnings?.map((warning, index) => (
            <div key={index} className="px-4 pb-1 pt-3 sm:px-5">
              <Notice tone="warning">{warning}</Notice>
            </div>
          ))}
          {source.note ? (
            <div className="px-4 pb-1 pt-3 sm:px-5">
              <Notice tone="info">{source.note}</Notice>
            </div>
          ) : null}

          <div className="p-4 pt-4 sm:p-5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-ink-soft">
                Raw preview · first {Math.min(previewRows.length, 8)} row{previewRows.length === 1 ? '' : 's'}
              </h3>
              <span className="text-[11.5px] font-medium text-ink-muted">Header &amp; column mapping happen in Step 2</span>
            </div>
            <div className="scroll-slim max-h-[290px] overflow-auto rounded-lg border border-line">
              <table className="data-table min-w-[640px]">
                <thead>
                  <tr>
                    <th className="w-11 text-center">#</th>
                    {Array.from({ length: previewCols }, (_, col) => (
                      <th key={col} className="min-w-[120px]">
                        Col {String.fromCharCode(65 + col)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {previewRows.map((row, rowIndex) => (
                    <tr key={rowIndex} className={row.every((cell) => !cell.trim()) ? 'bg-paper/60' : undefined}>
                      <td className="num text-center text-[11px] font-bold text-ink-muted">{rowIndex + 1}</td>
                      {Array.from({ length: previewCols }, (_, col) => (
                        <td key={col} className="max-w-[260px] truncate text-ink-soft">
                          {row[col]?.trim() ? row[col] : <span className="text-ink-muted/40">·</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      <section
        className={`card overflow-hidden transition-colors ${updateMode ? 'border-pine-300' : ''}`}
        aria-labelledby="update-mode-heading"
      >
        <div className="flex items-start gap-3.5 p-4 sm:p-5">
          <span
            className={`hidden h-10 w-10 shrink-0 items-center justify-center rounded-lg border sm:flex ${
              updateMode ? 'border-pine-700 bg-pine-700 text-white' : 'border-line bg-paper text-ink-soft'
            }`}
          >
            <PackageOpen className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 id="update-mode-heading" className="text-[15px] font-extrabold text-ink">
                Price Hike / Update Mode
              </h3>
              <span className={updateMode ? 'badge-green' : 'badge-neutral'}>{updateMode ? 'On' : 'Optional'}</span>
            </div>
            <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">
              Already have a store inventory? Add your new supplier list above and your existing inventory CSV here.
              Matched products (normalized SKU, then exact normalized name) get only their price updated; unmatched
              supplier items are flagged as new and appended.
            </p>
          </div>
          <Switch
            checked={updateMode}
            onChange={onUpdateModeChange}
            label="Enable Price Hike / Update Mode"
          />
        </div>

        {updateMode ? (
          <div className="border-t border-line bg-[#FAF9F5] p-4 sm:p-5">
            <input
              ref={inventoryInputRef}
              type="file"
              className="sr-only"
              accept=".csv,.xlsx,.xls"
              aria-label="Choose existing store inventory file"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) onInventoryFile(file);
              }}
            />

            {inventoryError ? (
              <Notice tone="error" className="mb-3" role="alert">
                {inventoryError}
              </Notice>
            ) : null}

            {inventoryLoading ? (
              <div className="flex items-center gap-3 rounded-lg border border-line bg-white px-4 py-4 text-sm font-semibold text-ink-soft">
                <RefreshCw className="h-4 w-4 animate-spin text-pine-600" aria-hidden="true" />
                Reading your existing inventory…
              </div>
            ) : inventory ? (
              <div className="rounded-lg border border-pine-200 bg-white p-4">
                <div className="flex flex-wrap items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-pine-50 text-pine-700">
                    <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-extrabold text-ink" title={inventory.fileName}>
                        {inventory.fileName}
                      </p>
                      <span className="badge-green">Inventory ready</span>
                    </div>
                    <p className="mt-1 text-xs font-medium text-ink-muted">
                      {inventory.items.length.toLocaleString()} priced item{inventory.items.length === 1 ? '' : 's'} ·{' '}
                      {inventory.totalRows.toLocaleString()} data row{inventory.totalRows === 1 ? '' : 's'} read
                      {inventory.ignoredRows > 0 ? ` · ${inventory.ignoredRows} ignored` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      className="btn-secondary px-3 py-2 text-xs"
                      onClick={() => inventoryInputRef.current?.click()}
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Replace
                    </button>
                    <button
                      type="button"
                      className="btn-ghost px-2.5 py-2 text-xs text-ink-muted"
                      onClick={onClearInventory}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Remove
                    </button>
                  </div>
                </div>
                {inventory.warnings.map((warning, index) => (
                  <Notice key={index} tone="warning" className="mt-3">
                    {warning}
                  </Notice>
                ))}
              </div>
            ) : (
              <div
                onDragEnter={(event) => {
                  event.preventDefault();
                  setDragging('inventory');
                }}
                onDragOver={(event) => {
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'copy';
                  if (dragging !== 'inventory') setDragging('inventory');
                }}
                onDragLeave={(event) => handleDragLeave(event, 'inventory')}
                onDrop={(event) => handleDrop(event, 'inventory')}
                className={`flex flex-col items-start gap-3 rounded-lg border border-dashed px-4 py-4 transition-colors sm:flex-row sm:items-center ${
                  dragging === 'inventory'
                    ? 'border-pine-500 bg-pine-50'
                    : 'border-line-strong bg-white hover:border-pine-400'
                }`}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-paper text-ink-soft">
                  <PackageOpen className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-extrabold text-ink">Drop your existing store inventory here</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                    .csv preferred (also .xlsx / .xls) · Shopify, WooCommerce, Daraz/POS exports or a simple SKU + price
                    sheet. Kept in this tab only.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn-secondary shrink-0 bg-white text-[13px]"
                  onClick={() => inventoryInputRef.current?.click()}
                >
                  <UploadCloud className="h-4 w-4" aria-hidden="true" />
                  Choose inventory file
                </button>
              </div>
            )}

            <p className="mt-3 text-xs leading-relaxed text-ink-muted">
              {inventory
                ? 'Update Mode is active. Step 3 will show which store prices changed, and exports will include the full updated inventory.'
                : 'Upload an existing inventory to activate matching. Until then, the list is treated as a standard price list.'}
            </p>
          </div>
        ) : null}
      </section>

      <div className="flex justify-end">
        <button type="button" className="btn-primary w-full px-5 py-3 sm:w-auto" disabled={!source} onClick={onContinue}>
          Continue to Clean &amp; Map
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
