import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calculator,
  Percent,
  RotateCcw,
  Search,
  Undo2,
  X,
} from 'lucide-react';
import type { EditableField, MatchResult, PricedRow, PriceRules, RowEdits } from '../types';
import {
  formatMoney,
  formatSignedMoney,
  parseRuleNumber,
  ROUNDING_OPTIONS,
  roundTo2,
} from '../lib/pricing';
import { ISSUE_LABELS } from '../lib/table';
import { IssueBadges, Notice, SectionHeading } from './ui';

interface Step3Props {
  pricedRows: PricedRow[];
  rules: PriceRules;
  onRulesChange: (next: PriceRules) => void;
  onResetRules: () => void;
  edits: RowEdits;
  editCount: number;
  onCellEdit: (rowId: string, field: EditableField, value: string) => void;
  onClearAllEdits: () => void;
  updateActive: boolean;
  matchByRowId: Record<string, MatchResult>;
  updatedCount: number;
  unchangedCount: number;
  newCount: number;
  retainedCount: number;
  canContinue: boolean;
  onBack: () => void;
  onContinue: () => void;
}

const PERCENT_PRESETS = [5, 7, 10, 15, 35, -5];
const ROW_RENDER_LIMIT = 150;

const CELL_BASE =
  'w-full rounded-lg border bg-white px-2.5 py-2 text-[13px] font-semibold text-ink shadow-[inset_0_1px_2px_rgba(20,35,29,0.03)] transition placeholder:font-medium placeholder:text-ink-muted/55 focus:outline-none focus:ring-2';
const CELL_NORMAL = `${CELL_BASE} border-line-strong focus:border-pine-500 focus:ring-pine-200`;
const CELL_WARN = `${CELL_BASE} border-amber-300 bg-amber-50/55 focus:border-amber-500 focus:ring-amber-100`;
const CELL_BAD = `${CELL_BASE} border-coral-500 bg-coral-50/65 focus:border-coral-600 focus:ring-coral-100`;
const CELL_MANUAL = `${CELL_BASE} border-pine-400 bg-pine-50/70 font-extrabold text-pine-900 focus:border-pine-600 focus:ring-pine-200`;

interface RowStatus {
  label: string;
  className: string;
  title: string;
}

function StatusBadge({ status }: { status: RowStatus }) {
  return (
    <span className={status.className} title={status.title}>
      {status.label}
    </span>
  );
}

export function Step3PriceRules({
  pricedRows,
  rules,
  onRulesChange,
  onResetRules,
  edits,
  editCount,
  onCellEdit,
  onClearAllEdits,
  updateActive,
  matchByRowId,
  updatedCount,
  unchangedCount,
  newCount,
  retainedCount,
  canContinue,
  onBack,
  onContinue,
}: Step3Props) {
  const [search, setSearch] = useState('');

  const percentValue = parseRuleNumber(rules.percent);
  const fixedValue = parseRuleNumber(rules.fixed);
  const roundingOption = ROUNDING_OPTIONS.find((option) => option.value === rules.rounding) ?? ROUNDING_OPTIONS[0];
  const prefix = rules.prefix.trim();
  const suffix = rules.suffix.trim();

  const statusFor = (row: PricedRow): RowStatus => {
    if (!row.name.trim()) {
      return { label: 'Needs name', className: 'badge-red', title: 'Add a product name to export this row.' };
    }
    if (row.finalPrice === null || row.finalPrice <= 0) {
      return {
        label: 'Needs price',
        className: 'badge-red',
        title: 'Fix the supplier price, correct the rule, or type a positive manual New Price.',
      };
    }
    if (updateActive) {
      const match = matchByRowId[row.id];
      if (!match) {
        return { label: 'Needs price', className: 'badge-red', title: 'This row cannot be priced yet.' };
      }
      if (match.status === 'updated') {
        return {
          label: 'Price updated',
          className: 'badge-green',
          title: `Matched store item — price changes from ${formatMoney(match.oldPrice ?? 0)} to ${formatMoney(row.finalPrice)}.`,
        };
      }
      if (match.status === 'unchanged') {
        return { label: 'Unchanged', className: 'badge-neutral', title: 'Matched a store item; the price is already the same.' };
      }
      return {
        label: 'New item',
        className: 'badge-blue',
        title: 'No SKU or normalized name match in the existing inventory — this item will be appended.',
      };
    }
    if (row.hasManualPrice) {
      return { label: 'Manual price', className: 'badge-blue', title: 'A manual New Price overrides the bulk rule for this row.' };
    }
    return { label: 'Ready', className: 'badge-green', title: 'Priced by the current bulk rule and ready to export.' };
  };

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return pricedRows;
    return pricedRows.filter((row) => {
      const match = updateActive ? matchByRowId[row.id] : undefined;
      const status = statusFor(row);
      const haystack = [
        row.name,
        row.sku,
        row.category,
        row.description,
        row.stock,
        row.barcode,
        String(row.sourceRowNumber),
        status.label,
        match?.status ?? '',
        match?.matchBy ?? '',
        row.hasManualPrice ? 'manual override' : '',
        ...row.issues.map((issue) => ISSUE_LABELS[issue]),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [pricedRows, search, updateActive, matchByRowId]);

  const shownRows = filtered.slice(0, ROW_RENDER_LIMIT);
  const hasSearch = search.trim().length > 0;
  const skuExample = `${prefix}PH-1001${suffix}`;

  return (
    <div className="space-y-5">
      <SectionHeading
        step="Step 03 · Price Rules"
        title="Apply the hike — or your margin."
        description="Enter a supplier increase, add a flat fee, pick how to round, and check before-and-after prices. Every row updates immediately, with no rounding twice."
      />

      <div className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pine-50 text-pine-700 ring-1 ring-pine-100">
              <Calculator className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-[15px] font-extrabold text-ink">Bulk pricing rules</h3>
              <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                Formula per row: <span className="font-semibold text-ink-soft">supplier price × (1 + % ÷ 100) + fixed fee</span>, then
                rounding, then any manual New Price.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {editCount > 0 ? (
              <button type="button" className="btn-ghost px-2.5 py-2 text-xs" onClick={onClearAllEdits}>
                <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                Reset inline edits ({editCount})
              </button>
            ) : null}
            <button type="button" className="btn-secondary px-3 py-2 text-xs" onClick={onResetRules}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset rules
            </button>
          </div>
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-12 lg:gap-0">
          <div className="space-y-4 lg:col-span-4 lg:pr-5">
            <div>
              <label htmlFor="rule-percent" className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink-muted">
                Percentage change
              </label>
              <div className="relative mt-1.5">
                <input
                  id="rule-percent"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0"
                  value={rules.percent}
                  onChange={(event) => onRulesChange({ ...rules, percent: event.target.value })}
                  className="field num pr-10 text-[15px] font-bold"
                />
                <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-sm font-extrabold text-ink-muted">
                  <Percent className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-muted">
                Supplier hike or retail margin. Use a negative value for a discount, e.g. <span className="font-mono font-semibold">-5</span>.
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <span className="mr-0.5 text-[10.5px] font-extrabold uppercase tracking-[0.1em] text-ink-muted">Quick set</span>
                {PERCENT_PRESETS.map((preset) => {
                  const active = rules.percent.trim() !== '' && Math.abs(percentValue - preset) < 1e-9;
                  return (
                    <button
                      key={preset}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onRulesChange({ ...rules, percent: String(preset) })}
                      className={`num rounded-lg border px-2 py-1 text-[11.5px] font-extrabold transition ${
                        active
                          ? 'border-pine-700 bg-pine-700 text-white'
                          : 'border-line bg-white text-ink-soft hover:border-pine-300 hover:bg-pine-50'
                      }`}
                    >
                      {preset > 0 ? '+' : ''}
                      {preset}%
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="rule-fixed" className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink-muted">
                Fixed fee addition
              </label>
              <div className="relative mt-1.5">
                <input
                  id="rule-fixed"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0"
                  value={rules.fixed}
                  onChange={(event) => onRulesChange({ ...rules, fixed: event.target.value })}
                  className="field num pr-14 text-[15px] font-bold"
                />
                <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-[11px] font-extrabold uppercase tracking-wide text-ink-muted">
                  flat
                </span>
              </div>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-muted">
                Added after the percentage, in the same currency as your list. A negative value subtracts a flat amount.
              </p>
            </div>
          </div>

          <div className="lg:col-span-4 lg:border-l lg:border-line lg:px-5">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink-muted">Rounding mode</p>
            <div className="mt-2 grid grid-cols-2 gap-1.5" role="group" aria-label="Rounding mode">
              {ROUNDING_OPTIONS.map((option) => {
                const active = rules.rounding === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={active}
                    title={option.hint}
                    onClick={() => onRulesChange({ ...rules, rounding: option.value })}
                    className={`flex min-h-[42px] items-center justify-between gap-1.5 rounded-xl border px-3 py-2 text-left text-xs font-extrabold transition ${
                      active
                        ? 'border-pine-700 bg-pine-700 text-white shadow-[0_8px_18px_-12px_rgba(15,85,63,0.9)]'
                        : 'border-line bg-white text-ink-soft hover:border-pine-300 hover:bg-pine-50'
                    }`}
                  >
                    <span>{option.label}</span>
                    {active ? (
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-white" aria-hidden="true" />
                    ) : null}
                  </button>
                );
              })}
              <div className="hidden min-h-[42px] rounded-xl border border-dashed border-line px-3 py-2 text-[11px] font-semibold leading-snug text-ink-muted sm:flex sm:items-center">
                Charm endings round down: 1,450 → 1,449.99.
              </div>
            </div>
            <p className="mt-2.5 rounded-lg bg-paper px-3 py-2 text-[11.5px] font-semibold leading-relaxed text-ink-soft">
              Active rule: <span className="text-ink">{percentValue >= 0 ? '+' : ''}{percentValue}%</span>,{' '}
              <span className="text-ink">{fixedValue >= 0 ? '+' : ''}{fixedValue}</span> flat, then{' '}
              <span className="text-ink">{roundingOption.label}</span>.
            </p>
          </div>

          <div className="lg:col-span-4 lg:border-l lg:border-line lg:pl-5">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink-muted">SKU prefix / suffix</p>
            <div className="mt-2 grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="rule-prefix" className="text-[11px] font-bold text-ink-muted">
                  Prefix
                </label>
                <input
                  id="rule-prefix"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="e.g. PHM-"
                  value={rules.prefix}
                  onChange={(event) => onRulesChange({ ...rules, prefix: event.target.value })}
                  className="field-sm mt-1 font-mono"
                />
              </div>
              <div>
                <label htmlFor="rule-suffix" className="text-[11px] font-bold text-ink-muted">
                  Suffix
                </label>
                <input
                  id="rule-suffix"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="e.g. -PK"
                  value={rules.suffix}
                  onChange={(event) => onRulesChange({ ...rules, suffix: event.target.value })}
                  className="field-sm mt-1 font-mono"
                />
              </div>
            </div>
            <div className="mt-2.5 rounded-xl border border-line bg-[#FBFAF6] px-3 py-2.5">
              <p className="text-[10.5px] font-extrabold uppercase tracking-[0.1em] text-ink-muted">SKU preview</p>
              <p className="mt-1 break-all font-mono text-[12.5px] font-bold text-pine-800">
                PH-1001 <span className="text-ink-muted">→</span> {skuExample}
              </p>
            </div>
            <p className="mt-2.5 text-[11.5px] leading-relaxed text-ink-muted">
              {updateActive
                ? 'Applied to new items only in Update Mode — matched store items keep their existing SKU and only their price changes. '
                : 'Applied to exported SKUs. Update matching always uses the original SKU. '}
              Leave both blank to keep SKUs untouched.
            </p>
          </div>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div>
            <h3 className="font-display text-[24px] font-semibold leading-tight tracking-tight text-ink">
              Before vs. after
            </h3>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-ink-muted">
              {updateActive
                ? 'Old Price is the matched store price. New items and flagged rows use the supplier price as the baseline. Type a New Price to override one row.'
                : 'Old Price is your cleaned supplier cost. Edit any flagged cell right in the table; type in New Price to override one row.'}
            </p>
          </div>
          <div className="relative w-full shrink-0 sm:w-[290px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
            <input
              type="text"
              role="searchbox"
              aria-label="Search preview rows"
              placeholder="Search product, SKU, status…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="field py-2.5 pl-9 pr-9 text-[13px]"
            />
            {hasSearch ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-ink-muted transition hover:bg-paper hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>

        {updateActive ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-line bg-pine-50/60 px-4 py-3 text-xs font-semibold text-ink-soft sm:px-5">
            <span className="font-extrabold text-pine-900">Update Mode active</span>
            <span>
              <strong className="num text-ink">{updatedCount}</strong> price{updatedCount === 1 ? '' : 's'} updated
            </span>
            <span>
              <strong className="num text-ink">{unchangedCount}</strong> unchanged
            </span>
            <span>
              <strong className="num text-ink">{newCount}</strong> new item{newCount === 1 ? '' : 's'} to append
            </span>
            <span>
              <strong className="num text-ink">{retainedCount}</strong> existing item{retainedCount === 1 ? '' : 's'} kept unchanged
            </span>
          </div>
        ) : null}

        {pricedRows.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <p className="text-sm font-bold text-ink">No rows to price yet.</p>
            <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-ink-muted">
              Go back to Step 2 to choose a header row and map Product Name and Cost / Price. Rows below the header will
              appear here.
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <p className="text-sm font-bold text-ink">No rows match “{search.trim()}”.</p>
            <p className="mt-1 text-xs text-ink-muted">Try a product name, SKU, category, “new”, “updated” or an issue label.</p>
            <button type="button" className="btn-secondary mt-4 px-3 py-2 text-xs" onClick={() => setSearch('')}>
              Clear search
            </button>
          </div>
        ) : (
          <>
            <div className="scroll-slim max-h-[660px] overflow-auto">
              <table className="data-table min-w-[1040px]">
                <thead>
                  <tr>
                    <th className="w-14">Row</th>
                    <th className="min-w-[250px]">Product</th>
                    <th className="min-w-[132px]">SKU</th>
                    <th className="min-w-[142px] text-right">Old Price</th>
                    <th className="min-w-[142px] text-right">New Price</th>
                    <th className="min-w-[96px] text-right">Diff</th>
                    <th className="min-w-[128px]">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {shownRows.map((row) => {
                    const edit = edits[row.id] ?? {};
                    const match = updateActive ? matchByRowId[row.id] : undefined;
                    const matchedExisting = Boolean(updateActive && match && match.existingId !== null && match.oldPrice !== null);
                    const status = statusFor(row);
                    const oldInputValue = edit.price !== undefined ? edit.price : row.cleanedPrice;
                    const oldIsBad = row.basePrice === null;
                    const skuFlagged = !row.sku.trim() || row.issues.includes('duplicate-sku');
                    const nameBad = !row.name.trim();
                    const newInputValue = edit.newPrice ?? '';
                    const newIsManual = newInputValue.trim() !== '';
                    const newIsInvalid = newIsManual && (row.finalPrice === null || row.finalPrice <= 0);
                    const computedPlaceholder =
                      row.computedPrice !== null ? formatMoney(row.computedPrice) : '—';

                    const diffBase = matchedExisting && match?.oldPrice != null ? match.oldPrice : row.basePrice;
                    const diff =
                      row.finalPrice !== null && diffBase !== null ? roundTo2(row.finalPrice - diffBase) : null;
                    const diffClass =
                      diff === null
                        ? 'text-ink-muted'
                        : Math.abs(diff) < 0.005
                          ? 'text-ink-muted'
                          : diff > 0
                            ? 'text-pine-700'
                            : 'text-coral-600';

                    return (
                      <tr key={row.id} className="align-top">
                        <td className="num pt-3.5 text-center text-[11.5px] font-bold text-ink-muted">
                          {row.sourceRowNumber}
                        </td>

                        <td>
                          <input
                            type="text"
                            aria-label={`Product name, row ${row.sourceRowNumber}`}
                            title="Edit product name inline"
                            value={row.name}
                            onChange={(event) => onCellEdit(row.id, 'name', event.target.value)}
                            placeholder="Product name"
                            className={`${nameBad ? CELL_BAD : CELL_NORMAL} min-w-[230px]`}
                          />
                          {row.issues.length > 0 ? (
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              <IssueBadges issues={row.issues} />
                            </div>
                          ) : null}
                          {row.hasManualPrice && !newIsInvalid ? (
                            <p className="mt-1 text-[10.5px] font-bold text-pine-700">Manual New Price override</p>
                          ) : null}
                        </td>

                        <td>
                          <input
                            type="text"
                            aria-label={`SKU, row ${row.sourceRowNumber}`}
                            title={
                              row.issues.includes('duplicate-sku')
                                ? 'Duplicate SKU — make it unique'
                                : 'Edit SKU inline'
                            }
                            value={row.sku}
                            onChange={(event) => onCellEdit(row.id, 'sku', event.target.value)}
                            placeholder="Missing SKU"
                            spellCheck={false}
                            className={`${skuFlagged ? CELL_WARN : CELL_NORMAL} num min-w-[118px]`}
                          />
                          {row.issues.includes('duplicate-sku') ? (
                            <p className="mt-1 text-[10.5px] font-bold text-amber-700">Not unique</p>
                          ) : null}
                        </td>

                        <td className="text-right">
                          {matchedExisting && match ? (
                            <div className="rounded-lg border border-transparent px-2.5 py-2">
                              <span className="num block text-[13.5px] font-extrabold text-ink">
                                {formatMoney(match.oldPrice as number)}
                              </span>
                              <span className="mt-0.5 block text-[10px] font-bold uppercase tracking-wide text-ink-muted">
                                Store price{match.matchBy === 'name' ? ' · via name' : ''}
                              </span>
                            </div>
                          ) : (
                            <>
                              <input
                                type="text"
                                inputMode="decimal"
                                autoComplete="off"
                                aria-label={`Supplier price, row ${row.sourceRowNumber}`}
                                title="Edit supplier price inline. Currency symbols and commas are fine."
                                value={oldInputValue}
                                onChange={(event) => onCellEdit(row.id, 'price', event.target.value)}
                                placeholder="0.00"
                                className={`${oldIsBad ? CELL_BAD : CELL_NORMAL} num min-w-[128px] text-right`}
                              />
                              <span className="mt-1 block pr-1 text-[10px] font-bold uppercase tracking-wide text-ink-muted">
                                Supplier price
                              </span>
                            </>
                          )}
                        </td>

                        <td className="text-right">
                          <input
                            type="text"
                            inputMode="decimal"
                            autoComplete="off"
                            aria-label={`New price, row ${row.sourceRowNumber}`}
                            title="Leave blank to use the bulk rule. Type a value to override this row; clear it to reset."
                            value={newInputValue}
                            onChange={(event) => onCellEdit(row.id, 'newPrice', event.target.value)}
                            placeholder={computedPlaceholder}
                            className={`${
                              newIsInvalid ? CELL_BAD : newIsManual ? CELL_MANUAL : CELL_NORMAL
                            } num min-w-[128px] text-right font-bold`}
                          />
                          {newIsInvalid ? (
                            <span className="mt-1 block pr-1 text-[10.5px] font-bold text-coral-600">
                              Enter a positive number
                            </span>
                          ) : newIsManual ? (
                            <span className="mt-1 block pr-1 text-[10px] font-bold uppercase tracking-wide text-pine-700">
                              Manual · clear to reset
                            </span>
                          ) : (
                            <span className="mt-1 block pr-1 text-[10px] font-bold uppercase tracking-wide text-ink-muted">
                              Auto from rule
                            </span>
                          )}
                        </td>

                        <td className="num whitespace-nowrap pt-3.5 text-right text-[13px] font-extrabold">
                          <span className={diffClass}>{diff === null ? '—' : formatSignedMoney(diff)}</span>
                        </td>

                        <td className="pt-3">
                          <StatusBadge status={status} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line bg-[#FBFAF6] px-4 py-2.5 text-[11.5px] font-medium text-ink-muted sm:px-5">
              <span>
                Showing <strong className="num font-bold text-ink-soft">{shownRows.length.toLocaleString()}</strong> of{' '}
                <strong className="num font-bold text-ink-soft">{filtered.length.toLocaleString()}</strong>{' '}
                {hasSearch ? 'matching' : 'total'} row{filtered.length === 1 ? '' : 's'}
                {filtered.length > ROW_RENDER_LIMIT ? ' — search to narrow the view; all rows are still priced and exported' : ''}.
              </span>
              <span className="flex items-center gap-1.5">
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                Every inline edit is saved in this browser session only.
              </span>
            </div>
          </>
        )}

        {!canContinue ? (
          <div className="px-4 pb-4 sm:px-5">
            <Notice tone="warning" className="mt-4">
              No export-ready rows yet. Fix the flagged prices above (or map the price column in Step 2) to unlock
              export. A manual New Price can rescue a row with a non-numeric supplier price.
            </Notice>
          </div>
        ) : null}
      </div>

      <div className="flex flex-col-reverse items-stretch justify-between gap-3 sm:flex-row sm:items-center">
        <button type="button" className="btn-secondary" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Clean &amp; Map
        </button>
        <div className="flex flex-col items-stretch gap-1.5 sm:items-end">
          <button
            type="button"
            className="btn-primary px-5 py-3"
            disabled={!canContinue}
            onClick={onContinue}
            title={canContinue ? undefined : 'Fix flagged prices first to unlock export'}
          >
            Review &amp; Export
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
          {!canContinue ? (
            <span className="text-center text-[11.5px] font-semibold text-coral-600 sm:text-right">
              At least one valid, priced row is needed.
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}
