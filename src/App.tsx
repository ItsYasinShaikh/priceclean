import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Info,
  LockKeyhole,
  ShieldCheck,
  Sparkles,
  Tags,
  X,
} from 'lucide-react';
import {
  DEFAULT_RULES,
  EMPTY_MAPPING,
  FIELD_KEYS,
  type ColumnMapping,
  type EditableField,
  type ExportFormat,
  type ExportScope,
  type FieldKey,
  type InventoryData,
  type LoadedSource,
  type PriceRules,
  type RowEdits,
  type SavedTemplate,
} from './types';
import { autoDetectMapping, buildNormalizedRows, applyPricing, countFlaggedRows, countIssueRows, detectHeaderRow } from './lib/table';
import { parsePastedText } from './lib/paste';
import { readInventoryFile, readSupplierFile } from './lib/files';
import { makeSampleSource } from './lib/sample';
import { loadTemplates, persistTemplates } from './lib/templates';
import { makeId } from './lib/text';
import { buildExportTable, buildUpdateResult, downloadExport, formatInfo, recordsForScope, type ExportFileKind } from './lib/exporters';
import { Step1Input, type InputTab } from './components/Step1Input';
import { Step2CleanMap } from './components/Step2CleanMap';
import { Step3PriceRules } from './components/Step3PriceRules';
import { Step4Export } from './components/Step4Export';
import { StatBar } from './components/ui';

type StepNumber = 1 | 2 | 3 | 4;
type ToastTone = 'success' | 'error' | 'info';

interface ToastState {
  id: number;
  message: string;
  tone: ToastTone;
}

const STEP_META: { step: StepNumber; label: string; sub: string }[] = [
  { step: 1, label: 'Input', sub: 'Upload or paste' },
  { step: 2, label: 'Clean & Map', sub: 'Header & columns' },
  { step: 3, label: 'Price Rules', sub: 'Markup & rounding' },
  { step: 4, label: 'Export', sub: 'Store-ready CSV' },
];

function friendlyError(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return 'Something unexpected went wrong while reading that file. Please try again.';
}

function truncate(text: string, max = 44): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function headersMatch(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((cell, index) => cell.trim().toLowerCase() === (b[index] ?? '').trim().toLowerCase());
}

export default function App() {
  const [activeStep, setActiveStep] = useState<StepNumber>(1);
  const [inputTab, setInputTab] = useState<InputTab>('upload');

  const [source, setSource] = useState<LoadedSource | null>(null);
  const [sourceLoading, setSourceLoading] = useState(false);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [pasteText, setPasteText] = useState('');

  const [headerRowIndex, setHeaderRowIndex] = useState(0);
  const [mapping, setMapping] = useState<ColumnMapping>({ ...EMPTY_MAPPING });
  const [skipSubtotals, setSkipSubtotals] = useState(true);
  const [showSkipped, setShowSkipped] = useState(false);

  const [rules, setRules] = useState<PriceRules>({ ...DEFAULT_RULES });
  const [edits, setEdits] = useState<RowEdits>({});

  const [templates, setTemplates] = useState<SavedTemplate[]>(() => loadTemplates());
  const [templateName, setTemplateName] = useState('');

  const [updateMode, setUpdateMode] = useState(false);
  const [inventory, setInventory] = useState<InventoryData | null>(null);
  const [inventoryLoading, setInventoryLoading] = useState(false);
  const [inventoryError, setInventoryError] = useState<string | null>(null);

  const [exportFormat, setExportFormat] = useState<ExportFormat>('shopify');
  const [exportScope, setExportScope] = useState<ExportScope>('test');
  const [vendor, setVendor] = useState('My Store');

  const [toast, setToast] = useState<ToastState | null>(null);

  const notify = useCallback((message: string, tone: ToastTone = 'success') => {
    setToast({ id: Date.now() + Math.random(), message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => {
      setToast((current) => (current && current.id === toast.id ? null : current));
    }, 5200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // ---------------------------------------------------------------- derived data

  const activeRows = useMemo(() => {
    if (!source) return [];
    const sheet = source.sheets[source.activeSheet] ?? source.sheets[0];
    return sheet?.rows ?? [];
  }, [source]);

  const columnCount = useMemo(
    () => activeRows.reduce((max, row) => Math.max(max, row.length), 0),
    [activeRows],
  );

  const safeHeaderRowIndex = Math.min(Math.max(headerRowIndex, 0), Math.max(activeRows.length - 1, 0));
  const headerRow = activeRows[safeHeaderRowIndex] ?? [];

  const columnLabels = useMemo(
    () =>
      Array.from({ length: columnCount }, (_, index) => {
        const label = headerRow[index]?.trim();
        return label || `Column ${index + 1}`;
      }),
    [columnCount, headerRow],
  );

  const mappingValid =
    mapping.name !== null &&
    mapping.price !== null &&
    mapping.name >= 0 &&
    mapping.name < columnCount &&
    mapping.price >= 0 &&
    mapping.price < columnCount;

  const normalizedResult = useMemo(() => {
    if (!source) return { rows: [], skipped: [] };
    return buildNormalizedRows(activeRows, safeHeaderRowIndex, mapping, skipSubtotals, edits);
  }, [source, activeRows, safeHeaderRowIndex, mapping, skipSubtotals, edits]);

  const pricedRows = useMemo(
    () => applyPricing(normalizedResult.rows, rules, edits),
    [normalizedResult.rows, rules, edits],
  );

  const updateActive = updateMode && inventory !== null;

  const updateResult = useMemo(
    () =>
      buildUpdateResult(pricedRows, updateActive ? inventory : null, {
        prefix: rules.prefix,
        suffix: rules.suffix,
      }),
    [pricedRows, updateActive, inventory, rules.prefix, rules.suffix],
  );

  const pricedIssueCounts = useMemo(() => countIssueRows(pricedRows), [pricedRows]);
  const pricedFlaggedRows = useMemo(() => countFlaggedRows(pricedRows), [pricedRows]);
  const normalizedIssueCounts = useMemo(() => countIssueRows(normalizedResult.rows), [normalizedResult.rows]);
  const normalizedFlaggedRows = useMemo(() => countFlaggedRows(normalizedResult.rows), [normalizedResult.rows]);

  const exportRecords = updateResult.records;
  const scopeRecords = useMemo(() => recordsForScope(exportRecords, exportScope), [exportRecords, exportScope]);
  const exportTable = useMemo(
    () => buildExportTable(scopeRecords, exportFormat, vendor),
    [scopeRecords, exportFormat, vendor],
  );

  const editCount = Object.keys(edits).length;

  const stats = useMemo(() => {
    const breakdown: string[] = [];
    if (pricedIssueCounts['missing-sku'] > 0) breakdown.push(`${pricedIssueCounts['missing-sku']} missing SKU`);
    if (pricedIssueCounts['bad-price'] > 0) breakdown.push(`${pricedIssueCounts['bad-price']} bad price`);
    if (pricedIssueCounts['duplicate-sku'] > 0) breakdown.push(`${pricedIssueCounts['duplicate-sku']} duplicate SKU`);
    if (pricedIssueCounts['missing-name'] > 0) breakdown.push(`${pricedIssueCounts['missing-name']} missing name`);

    const totalRows = updateActive ? exportRecords.length : pricedRows.length;
    const validRows = exportRecords.length;
    const existingCount = inventory?.items.length ?? 0;
    const matchedCount = updateResult.updatedCount + updateResult.unchangedCount;

    return {
      totalRows,
      validRows,
      flaggedRows: pricedFlaggedRows,
      issueSummary: breakdown.join(' · '),
      updated: updateResult.updatedCount,
      totalCaption: updateActive
        ? `${existingCount.toLocaleString()} existing + ${updateResult.newCount.toLocaleString()} new`
        : normalizedResult.skipped.length > 0
          ? `${normalizedResult.skipped.length.toLocaleString()} skipped · cleaned rows`
          : 'rows after cleaning',
      validCaption: updateActive
        ? 'export-ready merged rows'
        : pricedRows.length > 0 && validRows < pricedRows.length
          ? `${(pricedRows.length - validRows).toLocaleString()} excluded — needs fixing`
          : pricedRows.length === 0
            ? 'no rows yet'
            : 'all rows export-ready',
      flaggedCaption: 'No row issues',
      updatedCaption:
        matchedCount > 0
          ? `of ${matchedCount.toLocaleString()} matched store row${matchedCount === 1 ? '' : 's'}`
          : 'no store rows matched yet',
    };
  }, [pricedIssueCounts, pricedFlaggedRows, pricedRows, normalizedResult.skipped.length, updateActive, exportRecords.length, inventory, updateResult]);

  // ---------------------------------------------------------------- navigation

  const canAccessStep = useCallback(
    (step: StepNumber): boolean => {
      if (step === 1) return true;
      if (!source) return false;
      if (step === 2) return true;
      if (!mappingValid) return false;
      if (step === 3) return true;
      return exportRecords.length > 0;
    },
    [source, mappingValid, exportRecords.length],
  );

  const stepDisabledReason = (step: StepNumber): string | undefined => {
    if (canAccessStep(step)) return undefined;
    if (!source) return 'Load a supplier list first';
    if (!mappingValid) return 'Map Product Name and Cost / Price first';
    return 'Fix at least one flagged price first';
  };

  const navigate = useCallback((step: StepNumber) => {
    setActiveStep(step);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const goToStep = (step: StepNumber) => {
    if (!canAccessStep(step)) return;
    navigate(step);
  };

  // ---------------------------------------------------------------- source handlers

  const applySource = useCallback((next: LoadedSource) => {
    const rows = next.sheets[next.activeSheet]?.rows ?? next.sheets[0]?.rows ?? [];
    const detected = detectHeaderRow(rows);
    setSource(next);
    setHeaderRowIndex(detected);
    setMapping(autoDetectMapping(rows[detected] ?? []));
    setEdits({});
    setShowSkipped(false);
    setSourceError(null);
  }, []);

  const handleSourceFile = async (file: File) => {
    if (sourceLoading) return;
    setSourceError(null);
    setSourceLoading(true);
    try {
      const next = await readSupplierFile(file);
      const nextRows = next.sheets[next.activeSheet]?.rows ?? next.sheets[0]?.rows ?? [];
      const detected = detectHeaderRow(nextRows);
      const detectedMapping = autoDetectMapping(nextRows[detected] ?? []);
      applySource(next);
      setInputTab('upload');
      navigate(2);
      if (detectedMapping.name === null || detectedMapping.price === null) {
        // Never claim success when the core columns were not found — the user must fix the mapping.
        notify(
          `“${next.label}” was read, but Product Name and Price columns weren't detected (header guess: Row ${detected + 1}). Check the header row and map the columns manually before continuing.`,
          'info',
        );
      } else {
        notify(`“${next.label}” loaded — header at Row ${detected + 1}; check the detected columns before continuing.`, 'success');
      }
    } catch (error) {
      const message = friendlyError(error);
      setSourceError(message);
      notify('That file could not be read. See the message in Step 1.', 'error');
    } finally {
      setSourceLoading(false);
    }
  };

  const handleParsePaste = () => {
    if (!pasteText.trim()) {
      setSourceError('Paste some supplier text first — one product per line, or a tab-separated table.');
      return;
    }
    setSourceError(null);
    const parsed = parsePastedText(pasteText);
    if (parsed.rows.length === 0 || parsed.itemCount === 0) {
      setSourceError(
        parsed.note ||
          'No product lines with a numeric price were found. Try a format like “Panadol 500mg - 1,450” or a tab-separated table.',
      );
      return;
    }
    const skippedSamples = parsed.skippedLines.slice(0, 2).map((line) => `“${truncate(line, 34)}”`);
    const warnings =
      parsed.mode === 'lines' && skippedSamples.length > 0
        ? [
            `Skipped ${parsed.skippedLines.length} non-item line${parsed.skippedLines.length === 1 ? '' : 's'} with no trailing price: ${skippedSamples.join(', ')}${parsed.skippedLines.length > 2 ? ', …' : ''}`,
          ]
        : undefined;
    const next: LoadedSource = {
      id: makeId('paste'),
      kind: 'paste',
      label: 'Pasted supplier text',
      format: 'text',
      sheets: [{ name: parsed.mode === 'delimited' ? 'Pasted table' : 'Pasted list', rows: parsed.rows }],
      activeSheet: 0,
      note: parsed.note,
      warnings,
    };
    applySource(next);
    setInputTab('paste');
    navigate(2);
    notify(`Parsed ${parsed.itemCount} item${parsed.itemCount === 1 ? '' : 's'} from pasted text. Check the mapping and cleaned preview.`, 'success');
  };

  const handleClearSource = () => {
    setSource(null);
    setHeaderRowIndex(0);
    setMapping({ ...EMPTY_MAPPING });
    setEdits({});
    setShowSkipped(false);
    setSourceError(null);
    setTemplateName('');
    navigate(1);
  };

  const handleSheetChange = (index: number) => {
    if (!source || index === source.activeSheet) return;
    const sheet = source.sheets[index];
    if (!sheet) return;
    const next: LoadedSource = { ...source, activeSheet: index };
    const detected = detectHeaderRow(sheet.rows);
    setSource(next);
    setHeaderRowIndex(detected);
    setMapping(autoDetectMapping(sheet.rows[detected] ?? []));
    setEdits({});
    setShowSkipped(false);
    notify(`Using worksheet “${sheet.name}” — header row and columns re-detected.`, 'info');
  };

  const handleLoadSample = () => {
    const sample = makeSampleSource();
    setRules({ ...DEFAULT_RULES, percent: '7' });
    setSkipSubtotals(true);
    setUpdateMode(false);
    setInventory(null);
    setInventoryError(null);
    setInventoryLoading(false);
    setSourceLoading(false);
    setInputTab('upload');
    setPasteText('');
    setExportFormat('shopify');
    setExportScope('test');
    setTemplateName('');
    applySource(sample);
    navigate(2);
    notify('Sample loaded: title rows, mixed currency formats and subtotals handled — with a +7% increase preset.', 'success');
  };

  // ---------------------------------------------------------------- mapping handlers

  const handleHeaderRowChange = (index: number) => {
    if (!source) return;
    const nextIndex = Math.min(Math.max(index, 0), Math.max(activeRows.length - 1, 0));
    if (nextIndex === safeHeaderRowIndex) return;
    setHeaderRowIndex(nextIndex);
    setMapping(autoDetectMapping(activeRows[nextIndex] ?? []));
    setEdits({});
    setShowSkipped(false);
  };

  const handleMappingChange = (field: FieldKey, column: number | null) => {
    if (Object.keys(edits).length > 0) {
      setEdits({});
      notify('Column mapping changed — inline edits were reset to match the new fields.', 'info');
    }
    setMapping((previous) => ({ ...previous, [field]: column }));
  };

  const handleAutoMap = () => {
    if (!source) return;
    const next = autoDetectMapping(activeRows[safeHeaderRowIndex] ?? []);
    setMapping(next);
    if (Object.keys(edits).length > 0) {
      setEdits({});
      notify('Columns re-detected from the header row. Inline edits were reset — check each mapping.', 'info');
    } else {
      notify('Columns re-detected from the header row. Check each mapping before continuing.', 'info');
    }
  };

  const handleSkipSubtotalsChange = (next: boolean) => {
    setSkipSubtotals(next);
    if (!next) setShowSkipped(false);
  };

  // ---------------------------------------------------------------- template handlers

  const handleSaveTemplate = () => {
    if (!source) return;
    const name = templateName.trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!name) {
      notify('Give the template a name first — for example “ABC Pharma”.', 'error');
      return;
    }
    const existing = templates.find((template) => template.name.toLowerCase() === name.toLowerCase());
    const nextTemplate: SavedTemplate = {
      id: existing?.id ?? makeId('tpl'),
      name,
      savedAt: new Date().toISOString(),
      headerRowIndex: safeHeaderRowIndex,
      headerSignature: (activeRows[safeHeaderRowIndex] ?? []).map((cell) => cell.trim()),
      mapping: { ...mapping },
      rules: { ...rules },
      skipSubtotals,
    };
    const next = existing
      ? templates.map((template) => (template.id === existing.id ? nextTemplate : template))
      : [...templates, nextTemplate];
    if (persistTemplates(next)) {
      setTemplates(next);
      setTemplateName('');
      notify(
        existing
          ? `Updated template “${name}” in this browser.`
          : `Saved template “${name}” — header row, mapping and price rules are ready to reload.`,
        'success',
      );
    } else {
      notify('Browser storage is unavailable or full, so the template could not be saved.', 'error');
    }
  };

  const handleLoadTemplate = (template: SavedTemplate) => {
    if (!source) return;
    if (template.headerRowIndex >= activeRows.length) {
      notify(
        `Template “${template.name}” expects header row ${template.headerRowIndex + 1}, but this sheet has only ${activeRows.length} rows.`,
        'error',
      );
      return;
    }
    const width = activeRows.reduce((max, row) => Math.max(max, row.length), 0);
    const nextMapping: ColumnMapping = { ...EMPTY_MAPPING };
    let dropped = 0;
    for (const field of FIELD_KEYS) {
      const column = template.mapping[field];
      if (column === null) {
        nextMapping[field] = null;
      } else if (column >= 0 && column < width) {
        nextMapping[field] = column;
      } else {
        nextMapping[field] = null;
        dropped += 1;
      }
    }
    const currentHeader = (activeRows[template.headerRowIndex] ?? []).map((cell) => cell.trim());
    const signatureMatches = template.headerSignature.length > 0 && headersMatch(currentHeader, template.headerSignature);

    setHeaderRowIndex(template.headerRowIndex);
    setMapping(nextMapping);
    setRules({ ...template.rules });
    setSkipSubtotals(template.skipSubtotals);
    setEdits({});
    setShowSkipped(false);
    setTemplateName(template.name);

    if (dropped > 0) {
      notify(
        `Loaded “${template.name}”, but ${dropped} mapped column${dropped === 1 ? '' : 's'} don't exist in this sheet — check the mapping.`,
        'info',
      );
    } else if (!signatureMatches) {
      notify(
        `Loaded “${template.name}”. This sheet's header differs from the saved one, so double-check the column mapping.`,
        'info',
      );
    } else {
      notify(`Loaded template “${template.name}” — header row, mapping and price rules applied.`, 'success');
    }
  };

  const handleDeleteTemplate = (id: string) => {
    const target = templates.find((template) => template.id === id);
    const next = templates.filter((template) => template.id !== id);
    if (persistTemplates(next)) {
      setTemplates(next);
      if (target) notify(`Deleted template “${target.name}”.`, 'info');
    } else {
      notify('Browser storage is unavailable, so the template could not be deleted.', 'error');
    }
  };

  // ---------------------------------------------------------------- update mode handlers

  const handleInventoryFile = async (file: File) => {
    if (inventoryLoading) return;
    setInventoryError(null);
    setInventoryLoading(true);
    try {
      const data = await readInventoryFile(file);
      setInventory(data);
      setUpdateMode(true);
      notify(`Existing inventory loaded: ${data.items.length} priced item${data.items.length === 1 ? '' : 's'}. Update Mode is on.`, 'success');
    } catch (error) {
      setInventoryError(friendlyError(error));
    } finally {
      setInventoryLoading(false);
    }
  };

  const handleClearInventory = () => {
    setInventory(null);
    setInventoryError(null);
  };

  // ---------------------------------------------------------------- pricing / inline edits

  const handleCellEdit = useCallback((rowId: string, field: EditableField, value: string) => {
    setEdits((previous) => {
      const row: Record<string, string> = { ...(previous[rowId] ?? {}) };
      if (field === 'newPrice' && value.trim() === '') delete row.newPrice;
      else row[field] = value;
      const next: RowEdits = { ...previous };
      if (Object.keys(row).length === 0) delete next[rowId];
      else next[rowId] = row;
      return next;
    });
  }, []);

  const handleClearAllEdits = () => {
    setEdits({});
    notify('Inline edits cleared — prices now come from the cleaned source values and bulk rules.', 'info');
  };

  const handleResetRules = () => {
    setRules({ ...DEFAULT_RULES });
    notify(
      editCount > 0
        ? 'Bulk rules reset. Inline edits, including manual New Prices, are still in place.'
        : 'Bulk price rules reset to zero.',
      'info',
    );
  };

  // ---------------------------------------------------------------- export

  const handleDownload = (kind: ExportFileKind) => {
    if (exportTable.rows.length === 0) {
      notify('No export-ready rows to download yet.', 'error');
      return;
    }
    try {
      const fileName = downloadExport(exportTable, exportFormat, exportScope, kind);
      notify(
        `Downloaded ${fileName} — ${exportTable.rows.length.toLocaleString()} row${exportTable.rows.length === 1 ? '' : 's'} · ${formatInfo(exportFormat).label}.`,
        'success',
      );
    } catch {
      notify('The download could not start. Check your browser download or pop-up permissions and try again.', 'error');
    }
  };

  const canContinueFromRules = exportRecords.length > 0;

  // ---------------------------------------------------------------- render

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-line/80 bg-paper/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1380px] flex-wrap items-center gap-x-4 gap-y-2.5 px-4 py-3 sm:px-6 lg:flex-nowrap lg:px-8">
          <button
            type="button"
            onClick={() => navigate(1)}
            className="flex shrink-0 items-center gap-2.5 rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pine-400 focus-visible:ring-offset-2"
            aria-label="PriceClean home — go to Step 1"
          >
            <span className="relative flex h-9 w-9 items-center justify-center rounded-[11px] bg-pine-800 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_8px_16px_-10px_rgba(11,56,44,0.8)]">
              <Tags className="h-[19px] w-[19px]" strokeWidth={2.2} aria-hidden="true" />
              <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-paper bg-amber-300" aria-hidden="true" />
            </span>
            <span className="leading-none">
              <span className="block font-display text-[23px] font-semibold tracking-[-0.02em] text-ink">
                PriceClean<span className="text-pine-600">.</span>
              </span>
              <span className="mt-1 hidden text-[9.5px] font-extrabold uppercase tracking-[0.15em] text-ink-muted sm:block">
                Supplier list → store CSV
              </span>
            </span>
          </button>

          <div className="order-3 flex w-full lg:order-none lg:w-auto lg:flex-1 lg:justify-center">
            <div className="inline-flex items-start justify-center gap-2 rounded-full border border-pine-200 bg-pine-50 px-3.5 py-2 text-[11.5px] font-bold leading-snug text-pine-900 sm:items-center">
              <ShieldCheck className="mt-px h-4 w-4 shrink-0 text-pine-700 sm:mt-0" aria-hidden="true" />
              <span>100% Browser-Based — Your files never leave your computer.</span>
            </div>
          </div>

          <button
            type="button"
            className="btn-secondary ml-auto shrink-0 border-pine-200 bg-white px-3.5 py-2.5 text-[13px] text-pine-900 hover:border-pine-300 hover:bg-pine-50 lg:ml-0"
            onClick={handleLoadSample}
            disabled={sourceLoading}
          >
            <Sparkles className="h-4 w-4 text-pine-700" aria-hidden="true" />
            <span>Load Sample Data</span>
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1380px] flex-1 px-4 pb-12 pt-6 sm:px-6 lg:px-8">
        <section className="mb-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
          <div>
            <p className="eyebrow">From messy list to clean shelf</p>
            <h1 className="mt-2 max-w-3xl text-balance font-display text-[34px] font-semibold leading-[1.06] tracking-[-0.028em] text-ink sm:text-[42px] lg:text-[46px]">
              Supplier list in. <span className="text-pine-700">Store-ready CSV out.</span>
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-soft sm:text-[15px]">
              Clean columns, fix flagged prices, apply a hike or your margin, then export to Shopify, WooCommerce or
              Daraz — right here in your browser. No account, no upload, no spreadsheet gymnastics.
            </p>
          </div>
          <div className="hidden items-center gap-3 rounded-2xl border border-line bg-white/70 px-4 py-3 text-xs font-semibold text-ink-soft shadow-card backdrop-blur lg:flex">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700 ring-1 ring-amber-100">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="max-w-[210px] leading-snug">
              First time here? <button type="button" className="font-extrabold text-pine-700 underline decoration-pine-300 underline-offset-2 hover:text-pine-900" onClick={handleLoadSample}>Load Sample Data</button> and follow the +7% example.
            </span>
          </div>
        </section>

        <nav aria-label="PriceClean steps" className="rounded-2xl border border-line bg-white/75 p-2 shadow-card backdrop-blur">
          <ol className="grid grid-cols-2 gap-1.5 lg:grid-cols-4">
            {STEP_META.map((meta) => {
              const active = activeStep === meta.step;
              const enabled = canAccessStep(meta.step);
              const done = meta.step < activeStep && enabled;
              const disabledReason = stepDisabledReason(meta.step);
              return (
                <li key={meta.step}>
                  <button
                    type="button"
                    onClick={() => goToStep(meta.step)}
                    disabled={!enabled}
                    aria-current={active ? 'step' : undefined}
                    title={disabledReason ?? (active ? `Current step: ${meta.label}` : `Go to ${meta.label}`)}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2.5 text-left transition sm:gap-3 sm:px-3.5 ${
                      active
                        ? 'bg-pine-800 text-white shadow-[0_14px_28px_-18px_rgba(11,56,44,0.9)]'
                        : enabled
                          ? 'text-ink hover:bg-pine-50'
                          : 'cursor-not-allowed text-ink-muted/55'
                    }`}
                  >
                    <span
                      className={`num flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[12px] font-extrabold transition ${
                        active
                          ? 'bg-white text-pine-900'
                          : done
                            ? 'bg-pine-100 text-pine-800 ring-1 ring-pine-200'
                            : enabled
                              ? 'bg-paper text-ink-soft ring-1 ring-line'
                              : 'bg-paper/70 text-ink-muted/50 ring-1 ring-line/70'
                      }`}
                      aria-hidden="true"
                    >
                      {done ? <Check className="h-4 w-4" strokeWidth={2.8} /> : `0${meta.step}`}
                    </span>
                    <span className="min-w-0 leading-tight">
                      <span
                        className={`block text-[9.5px] font-extrabold uppercase tracking-[0.15em] ${
                          active ? 'text-pine-200' : enabled ? 'text-pine-600' : 'text-ink-muted/60'
                        }`}
                      >
                        Step 0{meta.step}
                      </span>
                      <span className="mt-0.5 block truncate text-[13px] font-extrabold sm:text-sm">{meta.label}</span>
                      <span
                        className={`mt-0.5 hidden truncate text-[11px] font-semibold md:block ${
                          active ? 'text-pine-100/80' : enabled ? 'text-ink-muted' : 'text-ink-muted/50'
                        }`}
                      >
                        {meta.sub}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        {source && mappingValid ? (
          <div className="mt-4">
            <StatBar
              totalRows={stats.totalRows}
              validRows={stats.validRows}
              flaggedRows={stats.flaggedRows}
              issueSummary={stats.issueSummary}
              updated={stats.updated}
              updateActive={updateActive}
              totalCaption={stats.totalCaption}
              validCaption={stats.validCaption}
              flaggedCaption={stats.flaggedCaption}
              updatedCaption={stats.updatedCaption}
            />
          </div>
        ) : null}

        <div className="mt-5">
          {activeStep === 1 ? (
            <Step1Input
              source={source}
              inputTab={inputTab}
              onTabChange={(tab) => {
                setInputTab(tab);
                setSourceError(null);
              }}
              sourceLoading={sourceLoading}
              sourceError={sourceError}
              onSourceFile={handleSourceFile}
              onClearSource={handleClearSource}
              onContinue={() => navigate(2)}
              onSheetChange={handleSheetChange}
              pasteText={pasteText}
              onPasteTextChange={(value) => {
                setPasteText(value);
                if (sourceError) setSourceError(null);
              }}
              onParsePaste={handleParsePaste}
              updateMode={updateMode}
              onUpdateModeChange={setUpdateMode}
              inventory={inventory}
              inventoryLoading={inventoryLoading}
              inventoryError={inventoryError}
              onInventoryFile={handleInventoryFile}
              onClearInventory={handleClearInventory}
            />
          ) : null}

          {activeStep === 2 && source ? (
            <Step2CleanMap
              source={source}
              rows={activeRows}
              headerRowIndex={safeHeaderRowIndex}
              columnLabels={columnLabels}
              columnCount={columnCount}
              mapping={mapping}
              mappingValid={mappingValid}
              onMappingChange={handleMappingChange}
              onHeaderRowChange={handleHeaderRowChange}
              onAutoMap={handleAutoMap}
              onSheetChange={handleSheetChange}
              skipSubtotals={skipSubtotals}
              onSkipSubtotalsChange={handleSkipSubtotalsChange}
              showSkipped={showSkipped}
              onToggleShowSkipped={() => setShowSkipped((value) => !value)}
              normalized={normalizedResult.rows}
              skipped={normalizedResult.skipped}
              issues={normalizedIssueCounts}
              flaggedRows={normalizedFlaggedRows}
              templates={templates}
              templateName={templateName}
              onTemplateNameChange={setTemplateName}
              onSaveTemplate={handleSaveTemplate}
              onLoadTemplate={handleLoadTemplate}
              onDeleteTemplate={handleDeleteTemplate}
              onBack={() => navigate(1)}
              onContinue={() => {
                if (mappingValid) navigate(3);
              }}
            />
          ) : null}

          {activeStep === 3 && source && mappingValid ? (
            <Step3PriceRules
              pricedRows={pricedRows}
              rules={rules}
              onRulesChange={setRules}
              onResetRules={handleResetRules}
              edits={edits}
              editCount={editCount}
              onCellEdit={handleCellEdit}
              onClearAllEdits={handleClearAllEdits}
              updateActive={updateActive}
              matchByRowId={updateResult.matchByRowId}
              updatedCount={updateResult.updatedCount}
              unchangedCount={updateResult.unchangedCount}
              newCount={updateResult.newCount}
              retainedCount={updateResult.retainedCount}
              canContinue={canContinueFromRules}
              onBack={() => navigate(2)}
              onContinue={() => {
                if (canContinueFromRules) navigate(4);
              }}
            />
          ) : null}

          {activeStep === 4 && source && mappingValid ? (
            <Step4Export
              records={exportRecords}
              scopeRecords={scopeRecords}
              table={exportTable}
              format={exportFormat}
              onFormatChange={setExportFormat}
              scope={exportScope}
              onScopeChange={setExportScope}
              vendor={vendor}
              onVendorChange={setVendor}
              updateActive={updateActive}
              onDownload={handleDownload}
              onBack={() => navigate(3)}
            />
          ) : null}
        </div>
      </main>

      <footer className="border-t border-line/80 bg-white/35">
        <div className="mx-auto flex max-w-[1380px] flex-col items-center justify-between gap-2 px-4 py-5 text-center text-[11.5px] font-medium text-ink-muted sm:flex-row sm:px-6 sm:text-left lg:px-8">
          <p className="inline-flex items-center gap-2">
            <LockKeyhole className="h-3.5 w-3.5 shrink-0 text-pine-700" aria-hidden="true" />
            100% browser-based. No uploads, accounts, tracking cookies or third-party APIs.
          </p>
          <p>Saved templates live in this browser's local storage only.</p>
        </div>
      </footer>

      {toast ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex justify-center px-4">
          <div
            role={toast.tone === 'error' ? 'alert' : 'status'}
            aria-live={toast.tone === 'error' ? 'assertive' : 'polite'}
            className={`pointer-events-auto flex max-w-xl items-start gap-2.5 rounded-2xl border px-4 py-3 text-[13px] font-semibold leading-relaxed shadow-lift ${
              toast.tone === 'error'
                ? 'border-coral-200 bg-coral-700 text-white'
                : toast.tone === 'info'
                  ? 'border-line-strong bg-white text-ink'
                  : 'border-pine-700 bg-pine-900 text-white'
            }`}
          >
            {toast.tone === 'error' ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            ) : toast.tone === 'info' ? (
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-pine-700" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-pine-200" aria-hidden="true" />
            )}
            <span className="min-w-0 flex-1">{toast.message}</span>
            <button
              type="button"
              aria-label="Dismiss notification"
              className={`-mr-1 -mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition ${
                toast.tone === 'info' ? 'text-ink-muted hover:bg-paper hover:text-ink' : 'text-white/70 hover:bg-white/15 hover:text-white'
              }`}
              onClick={() => setToast(null)}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
