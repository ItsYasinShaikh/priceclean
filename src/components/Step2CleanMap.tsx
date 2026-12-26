import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  ChevronDown,
  MapPin,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  FIELD_KEYS,
  FIELD_LABELS,
  type ColumnMapping,
  type FieldKey,
  type IssueCounts,
  type LoadedSource,
  type NormalizedRow,
  type SavedTemplate,
} from '../types';
import type { SkippedRow } from '../lib/table';
import { formatMoney, ROUNDING_OPTIONS } from '../lib/pricing';
import { Notice, SectionHeading, Switch } from './ui';

interface Step2Props {
  source: LoadedSource;
  rows: string[][];
  headerRowIndex: number;
  columnLabels: string[];
  columnCount: number;
  mapping: ColumnMapping;
  mappingValid: boolean;
  onMappingChange: (field: FieldKey, column: number | null) => void;
  onHeaderRowChange: (index: number) => void;
  onAutoMap: () => void;
  onSheetChange: (index: number) => void;
  skipSubtotals: boolean;
  onSkipSubtotalsChange: (next: boolean) => void;
  showSkipped: boolean;
  onToggleShowSkipped: () => void;
  normalized: NormalizedRow[];
  skipped: SkippedRow[];
  issues: IssueCounts;
  flaggedRows: number;
  templates: SavedTemplate[];
  templateName: string;
  onTemplateNameChange: (value: string) => void;
  onSaveTemplate: () => void;
  onLoadTemplate: (template: SavedTemplate) => void;
  onDeleteTemplate: (id: string) => void;
  onBack: () => void;
  onContinue: () => void;
}

const FIELD_HELP: Record<FieldKey, string> = {
  sku: 'Supplier item code. Missing or duplicate SKUs are flagged for review.',
  name: 'Product title used for exports and update matching.',
  price: 'Supplier cost. Currency symbols, commas and /- are cleaned automatically.',
  category: 'Feeds Type & Tags (Shopify), Categories (Woo) and Category (POS).',
  stock: 'Inventory quantity. Non-numeric stock is exported as 0.',
  barcode: 'Used in the Daraz / Generic POS export.',
  description: 'Kept in the workspace; not part of the three export schemas.',
};

const FIELD_ORDER: FieldKey[] = ['sku', 'name', 'price', 'category', 'stock', 'barcode', 'description'];

export function columnLetter(index: number): string {
  let n = index;
  let out = '';
  while (n >= 0) {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  }
  return out;
}

function rowSnippet(cells: string[], maxLength = 74): string {
  const joined = cells
    .map((cell) => cell.trim())
    .filter(Boolean)
    .join('  |  ');
  if (!joined) return '(blank row)';
  return joined.length > maxLength ? `${joined.slice(0, maxLength - 1)}…` : joined;
}

function ruleSummary(template: SavedTemplate): string {
  const parts: string[] = [];
  const percent = template.rules.percent.trim();
  const fixed = template.rules.fixed.trim();
  if (percent) {
    const num = Number(percent);
    parts.push(`${Number.isFinite(num) && num > 0 ? '+' : ''}${percent}%`);
  }
  if (fixed) {
    const num = Number(fixed);
    parts.push(`fee ${Number.isFinite(num) && num > 0 ? '+' : ''}${fixed}`);
  }
  if (template.rules.rounding !== 'none') {
    const option = ROUNDING_OPTIONS.find((item) => item.value === template.rules.rounding);
    if (option) parts.push(option.label);
  }
  const prefix = template.rules.prefix.trim();
  const suffix = template.rules.suffix.trim();
  if (prefix || suffix) parts.push(`SKU ${prefix || ''}…${suffix || ''}`);
  return parts.length > 0 ? parts.join(' · ') : 'No bulk rules';
}

function HeaderRowPicker({
  rows,
  value,
  onChange,
}: {
  rows: string[][];
  value: number;
  onChange: (index: number) => void;
}) {
  const max = Math.max(rows.length, 1);
  const [draft, setDraft] = useState(String(value + 1));

  useEffect(() => {
    setDraft(String(value + 1));
  }, [value]);

  const commitDraft = () => {
    const parsed = Number(draft);
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= rows.length) {
      if (parsed - 1 !== value) onChange(parsed - 1);
      else setDraft(String(value + 1));
    } else {
      setDraft(String(value + 1));
    }
  };

  const selectLimit = Math.min(rows.length, 50);
  const selectIndices = Array.from({ length: selectLimit }, (_, i) => i);
  if (value >= selectLimit) selectIndices.push(value);

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line bg-[#FBFAF6] p-3.5 sm:flex-row sm:items-end">
      <div className="min-w-0 flex-1">
        <label htmlFor="header-row-select" className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink-muted">
          Header row
        </label>
        <select
          id="header-row-select"
          className="field mt-1.5 bg-white"
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
        >
          {selectIndices.map((index) => (
            <option key={index} value={index}>
              Row {index + 1} — {rowSnippet(rows[index] ?? [], 58)}
            </option>
          ))}
        </select>
      </div>
      <div className="flex items-end gap-2">
        <div>
          <label htmlFor="header-row-number" className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink-muted">
            Or row #
          </label>
          <input
            id="header-row-number"
            type="number"
            inputMode="numeric"
            min={1}
            max={max}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={commitDraft}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                commitDraft();
                (event.target as HTMLInputElement).blur();
              }
            }}
            className="field num mt-1.5 w-[86px] bg-white text-center"
          />
        </div>
        <span className="pb-2.5 text-xs font-medium text-ink-muted">of {rows.length.toLocaleString()}</span>
      </div>
    </div>
  );
}

export function Step2CleanMap({
  source,
  rows,
  headerRowIndex,
  columnLabels,
  columnCount,
  mapping,
  mappingValid,
  onMappingChange,
  onHeaderRowChange,
  onAutoMap,
  onSheetChange,
  skipSubtotals,
  onSkipSubtotalsChange,
  showSkipped,
  onToggleShowSkipped,
  normalized,
  skipped,
  issues,
  flaggedRows,
  templates,
  templateName,
  onTemplateNameChange,
  onSaveTemplate,
  onLoadTemplate,
  onDeleteTemplate,
  onBack,
  onContinue,
}: Step2Props) {
  const activeSheet = source.sheets[source.activeSheet] ?? source.sheets[0];
  const [showAllColumns, setShowAllColumns] = useState(false);
  const visibleLabels = showAllColumns ? columnLabels : columnLabels.slice(0, 14);

  const usage = new Map<number, FieldKey[]>();
  for (const field of FIELD_KEYS) {
    const col = mapping[field];
    if (col === null) continue;
    usage.set(col, [...(usage.get(col) ?? []), field]);
  }
  const duplicateColumns = new Set<number>();
  usage.forEach((fields, col) => {
    if (fields.length > 1) duplicateColumns.add(col);
  });
  const mappedCount = FIELD_KEYS.filter((field) => mapping[field] !== null).length;

  const previewLimit = 50;
  const previewRows = normalized.slice(0, previewLimit);
  const requiredMissing = !mappingValid;
  const flaggedSummary = flaggedRows > 0 ? `${flaggedRows} flagged row${flaggedRows === 1 ? '' : 's'}` : 'no row issues';

  return (
    <div className="space-y-5">
      <SectionHeading
        step="Step 02 · Clean & Map"
        title="Tell PriceClean what each column means."
        description="Pick the real header row, map source columns to store fields, then check the cleaned preview before applying any price rules."
        right={
          <span className="badge-neutral hidden sm:inline-flex">
            <MapPin className="h-3.5 w-3.5 text-pine-600" aria-hidden="true" />
            {activeSheet?.name ?? 'Sheet'}
          </span>
        }
      />

      <div className="card space-y-5 p-4 sm:p-5">
        {source.sheets.length > 1 ? (
          <div>
            <label htmlFor="mapping-sheet" className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink-muted">
              Worksheet to use
            </label>
            <select
              id="mapping-sheet"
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
            <p className="mt-1.5 text-xs text-ink-muted">
              {source.warnings?.[0] ?? 'Choose the worksheet that holds the supplier price list. Switching re-detects the header and resets edits.'}
            </p>
          </div>
        ) : null}

        <div>
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[11px] font-extrabold uppercase tracking-[0.13em] text-ink-muted">
              1 · Header row
            </h3>
            <span className="text-xs font-medium text-ink-muted">
              Rows above the header are ignored as titles or notes.
            </span>
          </div>
          <HeaderRowPicker rows={rows} value={headerRowIndex} onChange={onHeaderRowChange} />
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-bold text-ink-muted">
              Row {headerRowIndex + 1} columns:
            </span>
            {visibleLabels.map((label, index) => (
              <span
                key={`${label}-${index}`}
                className="inline-flex max-w-[230px] items-center gap-1.5 truncate rounded-md border border-line bg-white px-2 py-1 text-[11px] font-semibold text-ink-soft"
                title={label}
              >
                <span className="num text-[10px] font-extrabold text-pine-700">{columnLetter(index)}</span>
                <span className="truncate">{label || `Column ${index + 1}`}</span>
              </span>
            ))}
            {columnLabels.length > 14 ? (
              <button
                type="button"
                className="text-[11px] font-bold text-pine-700 underline decoration-pine-300 underline-offset-2 hover:text-pine-900"
                onClick={() => setShowAllColumns((value) => !value)}
              >
                {showAllColumns ? 'Show fewer' : `+${columnLabels.length - 14} more columns`}
              </button>
            ) : null}
          </div>
        </div>

        <div className="h-px bg-line" aria-hidden="true" />

        <div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-[11px] font-extrabold uppercase tracking-[0.13em] text-ink-muted">
                2 · Column mapping
              </h3>
              <p className="mt-1 text-xs font-medium text-ink-muted">
                {mappedCount} of 7 fields mapped from {columnCount} source column{columnCount === 1 ? '' : 's'}.
              </p>
            </div>
            <button type="button" className="btn-secondary px-3 py-2 text-xs" onClick={onAutoMap}>
              <Sparkles className="h-3.5 w-3.5 text-pine-700" aria-hidden="true" />
              Re-detect columns
            </button>
          </div>

          {requiredMissing ? (
            <Notice tone="warning" className="mb-3">
              Map both <strong>Product Name</strong> and <strong>Cost / Price</strong> to unlock price rules and export.
              SKU is optional, but rows without one will be flagged.
            </Notice>
          ) : null}
          {duplicateColumns.size > 0 ? (
            <Notice tone="warning" className="mb-3">
              One source column is mapped to more than one field. That works, but double-check it's intentional.
            </Notice>
          ) : null}

          <div className="grid gap-2.5 md:grid-cols-2">
            {FIELD_ORDER.map((field) => {
              const col = mapping[field];
              const required = field === 'name' || field === 'price';
              const isDuplicate = col !== null && duplicateColumns.has(col);
              const otherFields = col !== null ? (usage.get(col) ?? []).filter((entry) => entry !== field) : [];
              const selectId = `map-${field}`;
              return (
                <div
                  key={field}
                  className={`rounded-xl border p-3.5 transition-colors ${
                    isDuplicate
                      ? 'border-amber-200 bg-amber-50/40'
                      : required && col === null
                        ? 'border-coral-200 bg-coral-50/30'
                        : 'border-line bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <label htmlFor={selectId} className="block text-[13px] font-extrabold text-ink">
                        {FIELD_LABELS[field]}
                      </label>
                      <p className="mt-0.5 text-[11.5px] leading-snug text-ink-muted">{FIELD_HELP[field]}</p>
                    </div>
                    {required ? (
                      col === null ? (
                        <span className="badge-red shrink-0">Required</span>
                      ) : (
                        <span className="badge-green shrink-0">Required</span>
                      )
                    ) : field === 'sku' && col === null ? (
                      <span className="badge-amber shrink-0">Recommended</span>
                    ) : (
                      <span className="badge-neutral shrink-0">Optional</span>
                    )}
                  </div>
                  <select
                    id={selectId}
                    value={col === null ? '' : String(col)}
                    onChange={(event) => {
                      const value = event.target.value;
                      onMappingChange(field, value === '' ? null : Number(value));
                    }}
                    className={`field-sm mt-2.5 w-full bg-white ${isDuplicate ? 'border-amber-300' : ''}`}
                  >
                    <option value="">— Not mapped —</option>
                    {columnLabels.map((label, index) => (
                      <option key={index} value={index}>
                        {columnLetter(index)} · {label || `Column ${index + 1}`}
                      </option>
                    ))}
                  </select>
                  {isDuplicate ? (
                    <p className="mt-1.5 text-[11px] font-bold text-amber-700">
                      Also mapped to {otherFields.map((entry) => FIELD_LABELS[entry]).join(', ')}.
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="space-y-3 border-b border-line p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <Switch
                checked={skipSubtotals}
                onChange={onSkipSubtotalsChange}
                label="Auto-skip blank, section and subtotal rows"
              />
              <div>
                <p className="text-[13px] font-extrabold text-ink">Auto-skip blank, section &amp; subtotal rows</p>
                <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                  Ignores empty rows, section headings (like “---SECTION A---”) and lines labelled Subtotal, Grand
                  Total, Total Amount and similar. Turn off to keep every row in the data set.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {skipped.length > 0 ? (
                <span className="badge-amber">{skipped.length} skipped</span>
              ) : (
                <span className="badge-neutral">0 skipped</span>
              )}
              <button
                type="button"
                className="btn-secondary px-3 py-2 text-xs"
                aria-expanded={showSkipped}
                aria-controls="skipped-rows-panel"
                disabled={!skipSubtotals}
                onClick={onToggleShowSkipped}
              >
                Inspect skipped ({skipSubtotals ? skipped.length : 0})
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${showSkipped ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>

          {showSkipped && skipSubtotals ? (
            <div id="skipped-rows-panel" className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5">
              <p className="text-xs font-bold leading-relaxed text-amber-700">
                These rows are skipped from cleaning, pricing and export. Turn off auto-skip above to include them.
              </p>
              {skipped.length === 0 ? (
                <p className="mt-2 text-xs font-medium text-ink-soft">
                  Nothing was skipped — no blank, section or subtotal rows were found below the header.
                </p>
              ) : (
                <ul className="scroll-slim mt-2.5 max-h-52 space-y-1.5 overflow-auto pr-1">
                  {skipped.slice(0, 100).map((row) => (
                    <li
                      key={`${row.rowIndex}-${row.reason}`}
                      className="flex items-start gap-2.5 rounded-lg bg-white/80 px-2.5 py-1.5 text-xs"
                    >
                      <span className="num w-14 shrink-0 font-bold text-ink-muted">Row {row.sourceRowNumber}</span>
                      <span className={row.reason === 'blank' ? 'badge-neutral shrink-0' : 'badge-amber shrink-0'}>
                        {row.reason === 'blank'
                          ? 'Blank'
                          : row.reason === 'section'
                            ? 'Section heading'
                            : 'Subtotal / total'}
                      </span>
                      <span className="min-w-0 break-words font-medium text-ink-soft">
                        {rowSnippet(row.cells, 120)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {skipped.length > 100 ? (
                <p className="mt-2 text-[11px] font-medium text-ink-muted">
                  Showing the first 100 of {skipped.length.toLocaleString()} skipped rows.
                </p>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-3 pt-4 sm:px-5">
          <div>
            <h3 className="font-display text-xl font-semibold tracking-tight text-ink">Cleaned preview</h3>
            <p className="mt-0.5 text-xs font-medium text-ink-muted">
              {normalized.length.toLocaleString()} row{normalized.length === 1 ? '' : 's'} after skipping · {flaggedSummary}
              {normalized.length > previewLimit ? ` · showing first ${previewLimit}` : ''}
            </p>
          </div>
          <span className="badge-neutral">Price strings cleaned</span>
        </div>

        {normalized.length === 0 ? (
          <div className="px-4 pb-6 pt-2 text-center sm:px-5">
            <p className="text-sm font-bold text-ink">No data rows below the selected header.</p>
            <p className="mt-1 text-xs text-ink-muted">
              Pick an earlier header row, turn off auto-skip, or check the worksheet.
            </p>
          </div>
        ) : (
          <div className="scroll-slim max-h-[480px] overflow-auto border-t border-line">
            <table className="data-table min-w-[900px]">
              <thead>
                <tr>
                  <th className="w-14">Row</th>
                  <th className="min-w-[250px]">Product Name</th>
                  <th className="min-w-[110px]">SKU</th>
                  <th className="min-w-[110px] text-right">Clean Price</th>
                  <th className="min-w-[130px]">Category</th>
                  <th className="min-w-[70px] text-right">Stock</th>
                  <th className="min-w-[210px]">Flags</th>
                </tr>
              </thead>
              <tbody>
                {previewRows.map((row) => {
                  const priceBad = row.basePrice === null;
                  return (
                    <tr key={row.id} className={row.issues.length > 0 ? 'bg-amber-50/25' : undefined}>
                      <td className="num text-xs font-bold text-ink-muted">{row.sourceRowNumber}</td>
                      <td className="font-semibold text-ink">
                        {row.name || <span className="font-bold text-coral-600">(missing name)</span>}
                      </td>
                      <td className="num text-[12.5px] font-semibold text-ink-soft">
                        {row.sku || <span className="font-sans text-xs font-semibold text-amber-700">—</span>}
                      </td>
                      <td
                        className={`num text-right font-bold ${priceBad ? 'text-coral-600' : 'text-ink'}`}
                        title={row.rawPrice ? `Raw: ${row.rawPrice}` : undefined}
                      >
                        {priceBad ? (
                          <span className="inline-flex flex-col items-end">
                            <span className="text-[12.5px]">{row.rawPrice || '(empty)'}</span>
                            <span className="text-[10px] font-bold uppercase tracking-wide text-coral-500">Not numeric</span>
                          </span>
                        ) : (
                          formatMoney(row.basePrice as number)
                        )}
                      </td>
                      <td className="text-ink-soft">{row.category || <span className="text-ink-muted/50">—</span>}</td>
                      <td className="num text-right text-ink-soft">{row.stock || <span className="text-ink-muted/50">—</span>}</td>
                      <td>
                        {row.issues.length === 0 ? (
                          <span className="badge-green">Clean</span>
                        ) : (
                          <span className="inline-flex flex-wrap gap-1">
                            {row.issues.map((issue) => (
                              <span
                                key={issue}
                                className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-bold leading-none ${
                                  issue === 'bad-price' || issue === 'missing-name'
                                    ? 'bg-coral-50 text-coral-700 ring-1 ring-inset ring-coral-100'
                                    : 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200'
                                }`}
                              >
                                {issue === 'bad-price'
                                  ? 'Bad price'
                                  : issue === 'missing-name'
                                    ? 'Missing name'
                                    : issue === 'missing-sku'
                                      ? 'Missing SKU'
                                      : 'Duplicate SKU'}
                              </span>
                            ))}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {normalized.length > previewLimit ? (
          <p className="border-t border-line bg-[#FBFAF6] px-4 py-2.5 text-xs font-medium text-ink-muted sm:px-5">
            Showing the first {previewLimit} of {normalized.length.toLocaleString()} rows. All rows flow into Step 3,
            where you can search and edit inline.
          </p>
        ) : null}
        {flaggedRows > 0 ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line bg-amber-50/40 px-4 py-2.5 text-[11.5px] font-semibold text-amber-700 sm:px-5">
            <span className="font-extrabold">Issue breakdown</span>
            {issues['missing-sku'] > 0 ? <span>{issues['missing-sku']} missing SKU</span> : null}
            {issues['bad-price'] > 0 ? <span>{issues['bad-price']} bad price</span> : null}
            {issues['missing-name'] > 0 ? <span>{issues['missing-name']} missing name</span> : null}
            {issues['duplicate-sku'] > 0 ? <span>{issues['duplicate-sku']} duplicate SKU row{issues['duplicate-sku'] === 1 ? '' : 's'}</span> : null}
            <span className="font-medium text-ink-muted">Fix missing names and bad prices inline in Step 3.</span>
          </div>
        ) : null}
      </div>

      <div className="rounded-2xl border border-line bg-[#FBFAF6] p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-xl">
            <p className="eyebrow flex items-center gap-1.5">
              <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
              Saved supplier templates
            </p>
            <h3 className="mt-1 font-display text-xl font-semibold tracking-tight text-ink">
              Reuse this header, mapping and rule set next month.
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              Stored only in this browser's local storage. No account needed, nothing synced.
            </p>
          </div>
          <div className="flex w-full flex-col gap-2 sm:flex-row lg:w-auto lg:max-w-md">
            <div className="flex-1">
              <label htmlFor="template-name" className="sr-only">
                Template name
              </label>
              <input
                id="template-name"
                type="text"
                className="field bg-white"
                placeholder='e.g. "ABC Pharma"'
                maxLength={60}
                value={templateName}
                onChange={(event) => onTemplateNameChange(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && templateName.trim()) {
                    event.preventDefault();
                    onSaveTemplate();
                  }
                }}
              />
            </div>
            <button
              type="button"
              className="btn-primary shrink-0"
              disabled={!templateName.trim()}
              onClick={onSaveTemplate}
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              Save template
            </button>
          </div>
        </div>

        {templates.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-line-strong bg-white/60 px-4 py-3.5 text-xs font-medium leading-relaxed text-ink-muted">
            No templates saved yet. Name this setup above — for example after your supplier — and load it in one click
            the next time you receive their price list.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">
            {templates.map((template) => (
              <li key={template.id} className="flex flex-wrap items-center gap-3 px-3.5 py-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-pine-50 text-pine-700">
                  <Bookmark className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-extrabold text-ink">{template.name}</p>
                  <p className="mt-0.5 truncate text-[11.5px] font-medium text-ink-muted">
                    Header row {template.headerRowIndex + 1} · {ruleSummary(template)}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    className="btn-secondary px-3 py-1.5 text-xs"
                    onClick={() => onLoadTemplate(template)}
                    title={`Load template “${template.name}”`}
                  >
                    Load
                  </button>
                  <button
                    type="button"
                    className="btn-danger-ghost p-2"
                    onClick={() => onDeleteTemplate(template.id)}
                    aria-label={`Delete template ${template.name}`}
                    title={`Delete template “${template.name}”`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-col-reverse items-stretch justify-between gap-3 sm:flex-row sm:items-center">
        <button type="button" className="btn-secondary" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to input
        </button>
        <div className="flex flex-col items-stretch gap-1.5 sm:items-end">
          <button
            type="button"
            className="btn-primary px-5 py-3"
            disabled={!mappingValid}
            onClick={onContinue}
            title={mappingValid ? undefined : 'Map Product Name and Cost / Price first'}
          >
            Continue to Price Rules
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
          {!mappingValid ? (
            <span className="text-center text-[11.5px] font-semibold text-coral-600 sm:text-right">
              Map Product Name + Cost / Price to continue.
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}
